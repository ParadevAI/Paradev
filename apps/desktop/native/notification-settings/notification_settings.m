#import <Foundation/Foundation.h>
#import <UserNotifications/UserNotifications.h>
#include <node_api.h>

// Runs inside the app, so macOS answers for the app's own bundle.
static napi_value GetAuthorization(napi_env env, napi_callback_info info) {
  __block UNAuthorizationStatus status = UNAuthorizationStatusNotDetermined;
  __block BOOL answered = NO;
  if ([NSBundle mainBundle].bundleIdentifier != nil) {
    dispatch_semaphore_t done = dispatch_semaphore_create(0);
    [[UNUserNotificationCenter currentNotificationCenter]
        getNotificationSettingsWithCompletionHandler:^(
            UNNotificationSettings *settings) {
          status = settings.authorizationStatus;
          answered = YES;
          dispatch_semaphore_signal(done);
        }];
    dispatch_semaphore_wait(
        done, dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC));
  }

  const char *name = "unknown";
  if (answered) {
    switch (status) {
    case UNAuthorizationStatusAuthorized:
    case UNAuthorizationStatusProvisional:
      name = "authorized";
      break;
    case UNAuthorizationStatusDenied:
      name = "denied";
      break;
    default:
      name = "notDetermined";
    }
  }
  napi_value result;
  napi_create_string_utf8(env, name, NAPI_AUTO_LENGTH, &result);
  return result;
}

static napi_value GetBundleIdentifier(napi_env env, napi_callback_info info) {
  NSString *identifier = [NSBundle mainBundle].bundleIdentifier ?: @"";
  napi_value result;
  napi_create_string_utf8(env, identifier.UTF8String, NAPI_AUTO_LENGTH,
                          &result);
  return result;
}

static napi_value Init(napi_env env, napi_value exports) {
  napi_value getAuthorization;
  napi_value getBundleIdentifier;
  napi_create_function(env, NULL, 0, GetAuthorization, NULL,
                       &getAuthorization);
  napi_create_function(env, NULL, 0, GetBundleIdentifier, NULL,
                       &getBundleIdentifier);
  napi_set_named_property(env, exports, "getAuthorization", getAuthorization);
  napi_set_named_property(env, exports, "getBundleIdentifier",
                          getBundleIdentifier);
  return exports;
}

NAPI_MODULE(NODE_GYP_MODULE_NAME, Init)
