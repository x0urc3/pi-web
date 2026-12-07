# Report host utilization from the plugin's own server half

Processor and memory readings exist only on the operating system of the machine that runs the session daemon, while the status bar lives in the browser. The plugin's server half samples host utilization on a fixed interval and serves the latest sample over the plugin's paired backend; the browser half polls that backend and renders the result.

## Consequences

- A machine reports its own use, so the indicator follows the selected machine and needs no cross-machine data path.
- Sampling cost is one set of readings per interval per machine, shared by every connected browser.
- The server half is loaded by the session daemon, so changing it needs a session-daemon restart on that machine; browser-only changes need a page reload.
- A metric the host machine does not report is shown as a placeholder rather than a zero.
