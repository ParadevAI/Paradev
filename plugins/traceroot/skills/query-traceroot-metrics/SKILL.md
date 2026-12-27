---
name: query-traceroot-metrics
description: Answer how many, how much, p95 latency, cost by model, error rate, or what a dashboard shows. Use when the user asks for numbers about their agent's traffic, cost, or errors.
argument-hint: the number you want and over what period, or the dashboard or widget name
allowed-tools: mcp__traceroot__list_dashboards, mcp__traceroot__get_dashboard, mcp__traceroot__get_dashboard_data, mcp__traceroot__get_widget, mcp__traceroot__get_widget_data, mcp__traceroot__run_widget_query, mcp__traceroot__get_sql_schema, mcp__traceroot__run_sql, mcp__traceroot__list_traces, mcp__traceroot__get_evaluation_run
---

# Get the number from the store, with its window

A metric answer is three things: what is counted, how it is aggregated, and
over which window. Settle all three before the first query, and put all three
in the answer.

## 1. Pin the question down

- **Spans or traces.** A trace is one run; a span is one step inside it.
  "How many runs" counts traces; "how many model calls" counts spans of kind
  `LLM`. "Error rate" can mean traces with at least one failed span or failed
  spans out of all spans, and the two differ widely. Pick one and say which.
- **Where cost lives.** Cost and tokens are recorded on model spans. A run's
  cost is the sum over its spans.
- **The window.** Use the user's. If they gave none, choose one and name it.
  Never shrink it quietly to make a query cheaper: nothing found in a window
  you narrowed is not evidence that nothing happened.
- **Production or evaluation.** Dashboards, widget queries and SQL count
  production traffic only. For an evaluation run's numbers use
  `get_evaluation_run` with the run's id or link; ask for it, no tool lists
  runs. `list_traces` also hides evaluation traces unless
  `include_evaluations: true`, so don't compare its rows with a metric.

## 2. Prefer the number they already track

When the user means a chart they look at ("the cost chart", "our error
widget"), answer from it so the figure matches their screen:
`list_dashboards`, `get_dashboard` for widget ids, then `get_widget_data` for
one widget or `get_dashboard_data` for the page. Read `get_widget` to learn
what a widget counts (view, metric, filters) rather than trusting its title.
Don't resend a saved widget's spec through `run_widget_query`.

## 3. Otherwise, widget query before SQL

- `run_widget_query` covers counts, sums, averages, percentiles and unique
  counts over the `spans` or `traces` view, with a breakdown and filters.
- `run_sql` is for what a widget can't express: joining spans to traces,
  ratios, per-run aggregates, the ten costliest runs. Read `get_sql_schema`
  first; the `traces` table has no cost or duration, so per-run figures
  aggregate the `spans` rows by `trace_id`. Bound time with plain
  comparisons on `span_start_time` or `trace_start_time` (`>=` and `<`
  against constants, joined by AND); a function around the column is
  refused. Aggregate inside the query: rows are capped.
- `list_traces` is not a counter. It stops at `limit` with no next page, so
  its length is a floor, not a total.

## 4. Ask for totals, don't add them up

For a total over the window, ask the store for that one number: a widget
query with a `number` display, or a SQL aggregate. Don't sum a chart's
buckets or a breakdown's rows. A breakdown folds its long tail and rows with
no value into an "other" bucket, and percentiles can't be added or averaged
across buckets at all. Query p95 over the whole window directly.

## 5. Report

The figure, its unit (latency is milliseconds), what it counts, and the
window the response says it answered for, including when retention clamped
it. Then:

- **Empty is not zero.** No rows means nothing matching was recorded; say
  so in words. Only a returned 0 is a 0.
- **Disagreeing reads.** Data is live, so re-run before explaining a
  difference. The usual causes are spans against traces, evaluation traffic,
  or two different windows; don't invent another.
- **Links.** Only URLs a tool result carried, never one built from an id.

## Anti-patterns

- **Averaging percentiles.** The mean of daily p95s is not the weekly p95.
- **Counting list rows.** A list of 20 traces says nothing about volume.
- **Trusting the title.** "Errors" may count spans, traces, or one
  error type; the spec says which.
