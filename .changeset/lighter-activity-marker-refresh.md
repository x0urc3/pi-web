---
"@jmfederico/pi-web": patch
---

Reduce the session daemon's per-heartbeat filesystem work. The activity marker of a session that is not being worked on now costs one read instead of a read and a stat, so a daemon hosting many sessions spends less time on the filesystem every two seconds.
