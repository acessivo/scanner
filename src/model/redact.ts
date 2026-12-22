const SECRET_NAME =
  /(pass(word)?|passwd|secret|token|csrf|xsrf|nonce|session|sid|auth|api[-_]?key|credential)/i;

/**
 * Removes values that may be secret from an HTML snippet before it is
 * written to a report: values of password and hidden inputs, and values of
 * attributes whose names look like secrets. The snippet stays readable.
 */
export function redactHtml(html: string): string {
  let out = html.replace(/<input\b[^>]*>/gi, (tag) =>
    /\btype\s*=\s*["']?(password|hidden)\b/i.test(tag)
      ? tag.replace(/(\bvalue\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)/i, '$1"[redacted]"')
      : tag,
  );
  out = out.replace(/<meta\b[^>]*>/gi, (tag) =>
    /\bname\s*=\s*["']?[^"'>\s]*(token|csrf|xsrf|nonce|secret)/i.test(tag)
      ? tag.replace(/(\bcontent\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)/i, '$1"[redacted]"')
      : tag,
  );
  out = out.replace(
    /(\s)([\w:-]+)(\s*=\s*)("[^"]*"|'[^']*')/g,
    (match, space: string, name: string, eq: string) =>
      SECRET_NAME.test(name) && !/^(aria-|autocomplete$|type$|for$|id$|class$)/i.test(name)
        ? `${space}${name}${eq}"[redacted]"`
        : match,
  );
  return out;
}
