const SECRET_NAME =
  /(pass(word)?|passwd|secret|token|csrf|xsrf|nonce|session|sid|auth|api[-_]?key|credential)/i;

/** Input types whose value is the button's label, not data someone entered. */
const BUTTON_TYPE = /\btype\s*=\s*["']?(submit|reset|button|image)\b/i;

const REDACTED = '"[redacted]"';

/** Replaces a non-empty `value` attribute in a start tag. */
function redactValue(tag: string): string {
  return tag.replace(
    /(\svalue\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)/i,
    (match, prefix: string, value: string) =>
      /^["']{2}$/.test(value) ? match : `${prefix}${REDACTED}`,
  );
}

/**
 * Removes values that may be secret or personal from an HTML snippet before
 * it is written to a report: the values of form fields (inputs other than
 * buttons, options and the text of text areas), since signed-in pages show
 * a person's own data in them; and values of attributes whose names look
 * like secrets, and of token meta tags. The snippet stays readable.
 */
export function redactHtml(html: string): string {
  let out = html.replace(/<input\b[^>]*>/gi, (tag) =>
    BUTTON_TYPE.test(tag) ? tag : redactValue(tag),
  );
  out = out.replace(/<option\b[^>]*>/gi, redactValue);
  out = out.replace(
    /(<textarea\b[^>]*>)([\s\S]*?)(<\/textarea>|$)/gi,
    (match, open: string, body: string, close: string) =>
      body.trim() ? `${open}[redacted]${close}` : match,
  );
  out = out.replace(/<meta\b[^>]*>/gi, (tag) =>
    /\bname\s*=\s*["']?[^"'>\s]*(token|csrf|xsrf|nonce|secret)/i.test(tag)
      ? tag.replace(/(\bcontent\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+)/i, `$1${REDACTED}`)
      : tag,
  );
  out = out.replace(
    /(\s)([\w:-]+)(\s*=\s*)("[^"]*"|'[^']*')/g,
    (match, space: string, name: string, eq: string) =>
      SECRET_NAME.test(name) && !/^(aria-|autocomplete$|type$|for$|id$|class$)/i.test(name)
        ? `${space}${name}${eq}${REDACTED}`
        : match,
  );
  return out;
}
