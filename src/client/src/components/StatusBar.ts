import { stylesheetIntegrationCapability } from "../plugins/styles";
import { LitElement, html, nothing } from "lit";
import { customElement, property } from "lit/decorators.js";
import type { SessionStatus } from "../api";
import type { StatusBarItem } from "../plugins/types";
import { formatCost, formatTokenCount } from "../utils/format";
import { statusBarStyles } from "./shared";
import { localization, LocalizationController } from "../localization/browser";
import definitions from "./statusBar.messages";

export const statusBarMessages = localization.registerMessages("core.statusBar", definitions);

@customElement("status-bar")
export class StatusBar extends LitElement {
  constructor() {
    super();
    stylesheetIntegrationCapability.createController(this);
    new LocalizationController(this);
  }

  @property({ attribute: false }) status: SessionStatus | undefined;

  /** Items contributed by plugins, already filtered and ordered by the host. */
  @property({ attribute: false }) items: readonly StatusBarItem[] = [];

  override render() {
    const status = this.status;
    if (status === undefined) return html`<div class="bar muted">${statusBarMessages.t("empty")}${this.renderItems()}</div>`;
    const context = status.contextUsage;
    const contextText = context
      ? context.percent == null
        ? statusBarMessages.t("contextSize", { size: formatTokenCount(context.contextWindow) })
        : statusBarMessages.t("contextUsage", {
          percent: localization.number(context.percent / 100, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 }),
          size: formatTokenCount(context.contextWindow),
        })
      : statusBarMessages.t("contextUnknown");
    const tokens = status.tokens;
    return html`
      <div class="bar">
        <span>↑${formatTokenCount(tokens.input)}</span>
        <span>↓${formatTokenCount(tokens.output)}</span>
        <span class="context">${contextText}</span>
        <span>${formatCost(status.cost)}</span>
        ${status.pendingMessageCount > 0 ? html`<span>${statusBarMessages.t("queued", { count: status.pendingMessageCount })}</span>` : null}
        ${this.renderItems()}
      </div>
    `;
  }

  private renderItems() {
    return this.items.map((item) => item.type === "text"
      ? html`<span title=${item.title ?? nothing}>${item.text}</span>`
      : item.render());
  }

  static override styles = statusBarStyles;
}
