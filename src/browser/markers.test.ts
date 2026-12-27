import { describe, expect, it } from 'vitest';

import { gateData, isSignInUrl, signInReason } from './markers.js';

describe('sign-in walls', () => {
  it('recognises sign-in pages by path and identity providers by host', () => {
    for (const url of [
      'https://example.com/login',
      'https://example.com/account/sign-in?next=/x',
      'https://example.com/wp-login.php',
      'https://example.com/pt/entrar',
      'https://accounts.google.com/o/oauth2',
      'https://login.example.com/',
    ]) {
      expect(isSignInUrl(new URL(url)), url).toBe(true);
    }
    for (const url of [
      'https://example.com/',
      'https://example.com/blog/how-to-login-safely',
      'https://example.com/logins-and-passwords',
      'https://identity.example.com/about',
    ]) {
      expect(isSignInUrl(new URL(url)), url).toBe(false);
    }
  });

  it('marks a 401 and a redirect to a sign-in page, but not a sign-in page asked for', () => {
    expect(signInReason('https://e.com/a', 'https://e.com/a', 401)).toMatch(/HTTP status 401/);
    expect(signInReason('https://e.com/account', 'https://e.com/login?next=1', 200)).toBe(
      'the page sent the scanner to a sign-in page (https://e.com/login)',
    );
    expect(signInReason('https://e.com/login', 'https://e.com/login?x=1', 200)).toBeUndefined();
    expect(signInReason('https://e.com/sign-in', 'https://e.com/login', 200)).toBeUndefined();
    expect(signInReason('https://e.com/old', 'https://e.com/new', 200)).toBeUndefined();
    // A page sampled as the sign-in page lands on it: that page is audited.
    expect(
      signInReason('https://e.com/account', 'https://e.com/login', 200, { signInPage: true }),
    ).toBeUndefined();
  });
});

describe('data/gates.json', () => {
  const data = gateData();

  it('has a review date, sources and phrases in every language', () => {
    expect(data.lastReviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data.sources.length).toBeGreaterThan(0);
    for (const [lang, words] of Object.entries(data.words)) {
      expect(words.age.length, lang).toBeGreaterThan(0);
      expect(words.paywall.length, lang).toBeGreaterThan(0);
      for (const w of [...words.age, ...words.paywall]) {
        expect(w, lang).toBe(w.toLowerCase().trim());
      }
    }
  });
});
