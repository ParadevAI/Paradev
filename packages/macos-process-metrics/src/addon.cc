#include <napi.h>

#ifdef __APPLE__
#include <arpa/inet.h>
#include <cerrno>
#include <cstring>
#include <libproc.h>
#include <sys/sysctl.h>

#include <string>
#include <vector>

namespace {

struct ProcessEntry {
    pid_t pid;
    pid_t ppid;
    std::string identity;
};

struct ListeningPort {
    pid_t pid;
    uint16_t port;
    std::string address;
    std::string processName;
    std::string socketId;
};

class PortSnapshotWorker : public Napi::AsyncWorker {
    Napi::Promise::Deferred deferred;
    std::vector<ProcessEntry> processes;
    std::vector<ListeningPort> ports;

    bool ReadProcessTable(std::vector<kinfo_proc>& table) {
        int mib[] = {CTL_KERN, KERN_PROC, KERN_PROC_ALL, 0};
        for (int attempt = 0; attempt < 3; attempt++) {
            size_t bytes = 0;
            if (sysctl(mib, 4, nullptr, &bytes, nullptr, 0) != 0) return false;
            table.resize(bytes / sizeof(kinfo_proc) + 256);
            bytes = table.size() * sizeof(kinfo_proc);
            if (sysctl(mib, 4, table.data(), &bytes, nullptr, 0) == 0) {
                table.resize(bytes / sizeof(kinfo_proc));
                return !table.empty();
            }
            if (errno != ENOMEM) return false;
        }
        return false;
    }

    template <typename Entry>
    bool ReadProcessHandles(pid_t pid, int flavor, uint32_t expected, std::vector<Entry>& handles) {
        handles.resize(static_cast<size_t>(expected) + 32);
        for (int attempt = 0; attempt < 3; attempt++) {
            const int capacity = static_cast<int>(handles.size() * sizeof(Entry));
            const int bytes = proc_pidinfo(pid, flavor, 0, handles.data(), capacity);
            if (bytes < capacity) {
                if (bytes > 0 && bytes % sizeof(Entry) != 0) return false;
                handles.resize(bytes > 0 ? bytes / sizeof(Entry) : 0);
                return true;
            }
            handles.resize(handles.size() * 2);
        }
        return false;
    }

    void AppendListener(pid_t pid, const proc_bsdinfo& process, const socket_fdinfo& socket) {
        if (socket.psi.soi_kind != SOCKINFO_TCP) return;
        const auto& tcp = socket.psi.soi_proto.pri_tcp;
        if (tcp.tcpsi_state != TSI_S_LISTEN) return;
        // IPv4-mapped binds retain the IPv6 socket domain.
        const int family = tcp.tcpsi_ini.insi_vflag == INI_IPV4 ? AF_INET : socket.psi.soi_family;
        if (family != AF_INET && family != AF_INET6) return;
        const void* address = family == AF_INET
            ? static_cast<const void*>(&tcp.tcpsi_ini.insi_laddr.ina_46.i46a_addr4)
            : static_cast<const void*>(&tcp.tcpsi_ini.insi_laddr.ina_6);
        char host[INET6_ADDRSTRLEN];
        if (!inet_ntop(family, address, host, sizeof(host))) return;
        const std::string name = process.pbi_name[0] != '\0'
            ? std::string(process.pbi_name, strnlen(process.pbi_name, sizeof(process.pbi_name)))
            : std::string(process.pbi_comm, strnlen(process.pbi_comm, sizeof(process.pbi_comm)));
        ports.push_back({pid, ntohs(tcp.tcpsi_ini.insi_lport), host, name,
            std::to_string(tcp.tcpsi_ini.insi_gencnt)});
    }

    void Execute() override {
        std::vector<kinfo_proc> table;
        if (!ReadProcessTable(table)) {
            SetError("Could not inspect the macOS process table");
            return;
        }
        processes.reserve(table.size());
        std::vector<proc_fdinfo> descriptors;
        std::vector<proc_fileportinfo> fileports;
        for (const auto& entry : table) {
            const pid_t pid = entry.kp_proc.p_pid;
            if (pid <= 0) continue;
            const auto& started = entry.kp_proc.p_starttime;
            const auto parent = entry.kp_eproc.e_ppid;
            const auto uid = entry.kp_eproc.e_ucred.cr_uid;
            const std::string name(entry.kp_proc.p_comm, strnlen(entry.kp_proc.p_comm, sizeof(entry.kp_proc.p_comm)));
            processes.push_back({pid, parent,
                std::to_string(started.tv_sec) + ":" + std::to_string(started.tv_usec) +
                ":" + std::to_string(parent) + ":" + std::to_string(uid) + ":" + name});

            struct proc_bsdinfo process;
            if (proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &process, sizeof(process)) != sizeof(process)) continue;
            if (process.pbi_start_tvsec != static_cast<uint64_t>(started.tv_sec) ||
                process.pbi_start_tvusec != static_cast<uint64_t>(started.tv_usec)) continue;
            if (!ReadProcessHandles(pid, PROC_PIDLISTFDS, process.pbi_nfiles, descriptors) ||
                !ReadProcessHandles(pid, PROC_PIDLISTFILEPORTS, 0, fileports)) {
                SetError("Could not inspect a complete macOS file-handle list");
                return;
            }
            const size_t firstPort = ports.size();
            for (const auto& fd : descriptors) {
                if (fd.proc_fdtype != PROX_FDTYPE_SOCKET) continue;
                struct socket_fdinfo socket;
                if (proc_pidfdinfo(pid, fd.proc_fd, PROC_PIDFDSOCKETINFO, &socket, sizeof(socket)) == sizeof(socket)) {
                    AppendListener(pid, process, socket);
                }
            }
            for (const auto& handle : fileports) {
                if (handle.proc_fdtype != PROX_FDTYPE_SOCKET) continue;
                struct socket_fdinfo socket;
                if (proc_pidfileportinfo(pid, handle.proc_fileport, PROC_PIDFILEPORTSOCKETINFO,
                                        &socket, sizeof(socket)) == sizeof(socket)) {
                    AppendListener(pid, process, socket);
                }
            }
            if (ports.size() != firstPort) {
                struct proc_bsdinfo current;
                if (proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &current, sizeof(current)) != sizeof(current) ||
                    current.pbi_start_tvsec != process.pbi_start_tvsec ||
                    current.pbi_start_tvusec != process.pbi_start_tvusec) {
                    ports.resize(firstPort);
                }
            }
        }
    }

    void OnOK() override {
        auto env = Env();
        auto result = Napi::Object::New(env);
        auto table = Napi::Array::New(env, processes.size());
        for (size_t i = 0; i < processes.size(); i++) {
            const auto& process = processes[i];
            auto row = Napi::Object::New(env);
            row.Set("pid", process.pid);
            row.Set("ppid", process.ppid);
            row.Set("identity", process.identity);
            table.Set(static_cast<uint32_t>(i), row);
        }
        auto listeners = Napi::Array::New(env, ports.size());
        for (size_t i = 0; i < ports.size(); i++) {
            const auto& port = ports[i];
            auto row = Napi::Object::New(env);
            row.Set("pid", port.pid);
            row.Set("port", port.port);
            row.Set("address", port.address);
            row.Set("processName", port.processName);
            row.Set("socketId", port.socketId);
            listeners.Set(static_cast<uint32_t>(i), row);
        }
        result.Set("table", table);
        result.Set("systemPorts", listeners);
        deferred.Resolve(result);
    }

    void OnError(const Napi::Error& error) override {
        deferred.Reject(error.Value());
    }

public:
    explicit PortSnapshotWorker(Napi::Env env) : Napi::AsyncWorker(env), deferred(Napi::Promise::Deferred::New(env)) {}

    Napi::Promise Promise() const { return deferred.Promise(); }
};

Napi::Value GetPortSnapshot(const Napi::CallbackInfo& info) {
    auto* worker = new PortSnapshotWorker(info.Env());
    auto promise = worker->Promise();
    worker->Queue();
    return promise;
}

} // namespace
#endif

/**
 * getPhysFootprints(pids: number[]): Record<number, number>
 *
 * On macOS, calls proc_pid_rusage() for each PID and returns the
 * ri_phys_footprint value (the same "Memory" figure Activity Monitor
 * shows — compressed physical footprint).
 *
 * On other platforms the function compiles but returns an empty object,
 * so callers can fall back to RSS.
 */
Napi::Value GetPhysFootprints(const Napi::CallbackInfo& info) {
    Napi::Env env = info.Env();

    if (info.Length() < 1 || !info[0].IsArray()) {
        Napi::TypeError::New(env, "Expected an array of PIDs")
            .ThrowAsJavaScriptException();
        return env.Null();
    }

    Napi::Array pidArray = info[0].As<Napi::Array>();
    Napi::Object result = Napi::Object::New(env);

#ifdef __APPLE__
    for (uint32_t i = 0; i < pidArray.Length(); i++) {
        Napi::Value val = pidArray[i];
        if (!val.IsNumber()) continue;

        pid_t pid = val.As<Napi::Number>().Int32Value();
        if (pid <= 0) continue;

        struct rusage_info_v4 ru;
        if (proc_pid_rusage(pid, RUSAGE_INFO_V4, (rusage_info_t *)&ru) == 0) {
            result.Set(
                static_cast<uint32_t>(pid),
                Napi::Number::New(env, static_cast<double>(ru.ri_phys_footprint))
            );
        }
    }
#endif

    return result;
}

Napi::Object Init(Napi::Env env, Napi::Object exports) {
    exports.Set("getPhysFootprints",
                Napi::Function::New(env, GetPhysFootprints));
#ifdef __APPLE__
    exports.Set("getPortSnapshot", Napi::Function::New(env, GetPortSnapshot));
#endif
    return exports;
}

NODE_API_MODULE(macos_process_metrics, Init)
