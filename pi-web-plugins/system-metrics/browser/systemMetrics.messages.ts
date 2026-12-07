import type { MessageDefinition } from "@jmfederico/pi-web/plugin-api";

function text<Values extends Record<string, string | number> = Record<string, never>>(message: string, description: string): MessageDefinition<Values> {
  return { message, description };
}

export default {
  cpu: text<{ percent: string }>("CPU {percent}", "Status bar CPU utilization label"),
  memory: text<{ percent: string }>("MEM {percent}", "Status bar memory utilization label"),
  unavailable: text("—", "Status bar metric the host does not report"),
  detailUnavailable: text("Host metrics are not available yet.", "Status bar tooltip before the first host sample"),
  detail: text<{ machine: string; percent: string; cores: number; load: string; used: string; total: string }>(
    "{machine} · CPU {percent} across {cores, plural, one {# core} other {# cores}} · load {load} · memory {used} of {total}",
    "Status bar tooltip with the host, CPU, load average, and memory detail",
  ),
};
