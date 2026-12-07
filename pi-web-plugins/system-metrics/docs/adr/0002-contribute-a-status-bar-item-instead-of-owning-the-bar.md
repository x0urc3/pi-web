# Contribute a status bar item instead of owning the status bar

The plugin needs a place in the status bar, which the host owns and renders from session status. The plugin contributes one indicator through the host's generic status bar contribution kind rather than owning the bar, replacing parts of it, or injecting markup into it.

## Consequences

- The host keeps ownership of session statistics; the plugin only appends its indicator, so a plugin failure cannot hide cost or context usage.
- The plugin depends on a contribution kind that exists only in browser API v5, so older hosts ignore the indicator instead of showing a broken one.
- The plugin uses only public plugin contracts and no host-internal libraries, so it can be published as an independent package without changing its behaviour.
- Ordering and failure handling of contributed items belong to the host, not to the plugin.
