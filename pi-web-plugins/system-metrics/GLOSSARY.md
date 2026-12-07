# System metrics

The vocabulary of the plugin that reports a machine's processor and memory use in the PI WEB status bar. It lives with the plugin so the terms stay defined if the plugin is published as an independent extension.

## Language

**Status bar**:
The non-interactive footer of a conversation that reports session statistics.
_Avoid_: footer bar, status footer

**Session status**:
The statistics of the running conversation shown in the status bar, such as token counts, context usage, and cost.
_Avoid_: session metrics, conversation stats

**Status bar item**:
An indicator contributed by a plugin to the status bar, shown next to the session status.
_Avoid_: status chip, status badge

**Host machine**:
The machine whose processor and memory the plugin reports. It is the machine that runs the session daemon serving the selected conversation, so a selected remote machine reports its own use.
_Avoid_: local machine, this machine

**Host utilization**:
The share of a host machine's processor time and memory that is in use.
_Avoid_: performance, resources, load

**Sample**:
One reading of host utilization taken at a point in time.
_Avoid_: measurement, reading, poll result

**Sample interval**:
The time between two consecutive samples.
_Avoid_: polling interval, refresh rate

**Unavailable metric**:
A metric the host machine does not report, such as load average on hosts without it. It is shown as a placeholder, never as zero.
_Avoid_: zero metric, missing value, failed metric

**Plugin contribution**:
A capability a plugin registers with the host to extend the interface, such as a status bar item.
_Avoid_: extension point, hook
