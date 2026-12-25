/**
 * Fills `{name}` tokens in a copy string.
 *
 * The config holds plain strings because a function cannot cross from the
 * server layout to a client component. A token with no value throws outside
 * production, so a test catches it before a subscriber could see `{count}`;
 * in production the token is left out rather than shown.
 */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (_token, name: string) => {
    const value = values[name];
    if (value === undefined) {
      if (process.env.NODE_ENV !== 'production') {
        throw new Error(`fill: no value for {${name}}`);
      }
      return '';
    }
    return String(value);
  });
}
