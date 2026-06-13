import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { chromium, firefox, webkit } from 'playwright';

const engines = { chromium, firefox, webkit };
const localHosts = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1']);
const safeProtocols = new Set(['about:', 'blob:', 'data:', 'file:']);
let instance;

export async function getBrowserPage(settings, action = {}) {
  const browserName = engines[settings.browser] ? settings.browser : 'chromium';
  const headless = Boolean(settings.headless);
  const viewport = resolveViewport(settings, action);

  if (instance && (instance.name !== browserName || instance.headless !== headless)) await closeBrowser();
  if (!instance) {
    const engine = engines[browserName];
    const browser = await engine.launch({ headless });
    const context = await browser.newContext({ viewport });
    await applyNetworkPolicy(context, settings);
    const page = await context.newPage();
    instance = { name: browserName, headless, browser, context, page, viewport, networkPolicyKey: policyKey(settings) };
  } else {
    await refreshNetworkPolicy(settings);
    if (instance.viewport.width !== viewport.width || instance.viewport.height !== viewport.height) {
      await instance.page.setViewportSize(viewport);
      instance.viewport = viewport;
    }
  }
  return instance.page;
}

export async function closeBrowser() {
  if (instance) await instance.browser.close();
  instance = undefined;
}

export async function runBrowserAction(action, settings) {
  const page = await getBrowserPage(settings, action);
  const { command, selector, value, url, key } = action;
  let commandResult = {};

  if (command === 'navigate') {
    validateUrl(url, settings);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  } else if (command === 'click') {
    requireSelector(selector);
    await page.locator(selector).click({ timeout: 10000 });
  } else if (command === 'type') {
    requireSelector(selector);
    await page.locator(selector).fill(value ?? '');
  } else if (command === 'press') {
    if (!key) throw new Error('key is required');
    await page.keyboard.press(key);
  } else if (command === 'select') {
    requireSelector(selector);
    commandResult = { selected: await page.locator(selector).selectOption(selectValues(action)) };
  } else if (command === 'wait') {
    await page.waitForTimeout(Math.min(Number(value) || 1000, 10000));
  } else if (command === 'evaluate') {
    if (!action.script) throw new Error('script is required');
    commandResult = { evaluation: await page.evaluate(action.script) };
  } else if (command === 'set_viewport') {
    await page.setViewportSize(resolveViewport(settings, action));
    instance.viewport = page.viewportSize();
  } else if (command !== 'inspect' && command !== 'screenshot') {
    throw new Error(`Unknown browser command: ${command}`);
  }

  await settlePage(page);
  validateUrl(page.url(), settings);

  const screenshot = settings.autoScreenshot === false && command !== 'screenshot' ? undefined : await captureScreenshot(page);
  const snapshot = await inspectSnapshot(page);
  return {
    title: await page.title(),
    url: page.url(),
    viewport: page.viewportSize(),
    screenshot,
    text: snapshot.text,
    snapshot,
    ...commandResult,
  };
}

function requireSelector(selector) {
  if (!selector) throw new Error('selector is required');
}

function validateUrl(url, settings) {
  if (!url) throw new Error('url is required');
  const parsed = new URL(url);
  if (safeProtocols.has(parsed.protocol)) return;
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(`Unsupported browser URL protocol: ${parsed.protocol}`);
  const isLocal = localHosts.has(normalizeHostname(parsed.hostname));
  if (!settings.allowNetwork && !isLocal) throw new Error('Network access is disabled in settings');
  const domains = parseDomains(settings.allowedDomains);
  const hostname = normalizeHostname(parsed.hostname);
  if (domains.length && !isLocal && !domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`))) {
    throw new Error(`Domain is not in the allowlist: ${parsed.hostname}`);
  }
}

function parseDomains(value = '') {
  return [...new Set(String(value)
    .split(/[\s,]+/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
    .map(normalizeAllowedDomain)
    .filter(Boolean))];
}

function normalizeAllowedDomain(value) {
  let item = value.replace(/^https?:\/\//i, '').split('/')[0].replace(/^\*\./, '');
  if (item.startsWith('[') && item.includes(']')) item = item.slice(1, item.indexOf(']'));
  else item = item.replace(/:\d+$/, '');
  return normalizeHostname(item);
}

function normalizeHostname(value = '') {
  return String(value).toLowerCase().replace(/^\[(.*)]$/, '$1').replace(/\.$/, '');
}

function resolveViewport(settings, action = {}) {
  return {
    width: clampViewport(action.viewportWidth ?? settings.viewportWidth, 320, 3840, 1440),
    height: clampViewport(action.viewportHeight ?? settings.viewportHeight, 320, 2400, 900),
  };
}

function clampViewport(value, min, max, fallback) {
  const number = Number.parseInt(value, 10);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function selectValues(action) {
  if (Array.isArray(action.values) && action.values.length) return action.values.map(String);
  return valueOrEmpty(action.value);
}

function valueOrEmpty(value) {
  return value === undefined || value === null ? '' : String(value);
}

function policyKey(settings) {
  return JSON.stringify({ allowNetwork: settings.allowNetwork !== false, allowedDomains: parseDomains(settings.allowedDomains) });
}

async function refreshNetworkPolicy(settings) {
  const nextKey = policyKey(settings);
  if (instance.networkPolicyKey === nextKey) return;
  await applyNetworkPolicy(instance.context, settings);
  instance.networkPolicyKey = nextKey;
}

async function applyNetworkPolicy(context, settings) {
  await context.unroute('**/*').catch(() => undefined);
  await context.route('**/*', (route) => {
    try {
      validateUrl(route.request().url(), settings);
      return route.continue();
    } catch {
      return route.abort('blockedbyclient');
    }
  });
}

async function settlePage(page) {
  await page.waitForLoadState('domcontentloaded', { timeout: 5000 }).catch(() => undefined);
}

async function captureScreenshot(page) {
  const screenshotDir = path.resolve('data/screenshots');
  await fs.mkdir(screenshotDir, { recursive: true });
  const fileName = `${Date.now()}-${randomUUID().slice(0, 6)}.png`;
  await page.screenshot({ path: path.join(screenshotDir, fileName), fullPage: false });
  return `/screenshots/${fileName}`;
}

async function inspectSnapshot(page) {
  const text = await page.locator('body').innerText({ timeout: 5000 }).catch(() => '');
  const structure = await inspectDom(page);
  return { text: text.slice(0, 12000), ...structure };
}

async function inspectDom(page) {
  return page.evaluate(() => {
    const maxItems = 30;
    const maxFormItems = 20;
    const fieldSelector = 'input:not([type="hidden"]), textarea, select';
    const buttonSelector = 'button, [role="button"], input[type="button"], input[type="submit"], input[type="reset"]';

    const visible = (element) => {
      const style = window.getComputedStyle(element);
      const box = element.getBoundingClientRect();
      return style.visibility !== 'hidden' && style.display !== 'none' && box.width > 0 && box.height > 0;
    };
    const clean = (value) => String(value || '').trim().replace(/\s+/g, ' ');
    const compact = (value, limit = 120) => clean(value).slice(0, limit) || undefined;
    const attr = (name, value) => `[${name}=${JSON.stringify(value)}]`;
    const unique = (selector) => {
      try { return document.querySelectorAll(selector).length === 1; } catch { return false; }
    };
    const labelFor = (element) => {
      const labelledBy = element.getAttribute('aria-labelledby');
      const labelledText = labelledBy && labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.textContent).filter(Boolean).join(' ');
      const labels = element.labels ? [...element.labels].map((label) => label.textContent).join(' ') : '';
      return compact(
        element.getAttribute('aria-label')
        || labelledText
        || labels
        || element.closest('label')?.textContent
        || element.getAttribute('placeholder')
        || element.getAttribute('title')
        || element.innerText
        || element.textContent
        || element.getAttribute('value')
        || element.getAttribute('name')
        || element.id,
      );
    };
    const pathSelector = (element) => {
      const parts = [];
      let current = element;
      while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.body && parts.length < 6) {
        const tag = current.tagName.toLowerCase();
        const siblings = current.parentElement ? [...current.parentElement.children].filter((child) => child.tagName === current.tagName) : [];
        const index = siblings.indexOf(current) + 1;
        parts.unshift(siblings.length > 1 ? `${tag}:nth-of-type(${index})` : tag);
        const candidate = parts.join(' > ');
        if (unique(candidate)) return candidate;
        current = current.parentElement;
      }
      return `body > ${parts.join(' > ')}`;
    };
    const selectorFor = (element) => {
      const tag = element.tagName.toLowerCase();
      const candidates = [];
      for (const name of ['data-testid', 'data-test', 'data-cy', 'aria-label', 'name', 'placeholder']) {
        const value = element.getAttribute(name);
        if (value) candidates.push(attr(name, value), `${tag}${attr(name, value)}`);
      }
      if (element.id) candidates.push(`#${CSS.escape(element.id)}`, `${tag}#${CSS.escape(element.id)}`);
      if (element.getAttribute('href')) candidates.push(`${tag}${attr('href', element.getAttribute('href'))}`);
      const selector = candidates.find(unique);
      return selector || pathSelector(element);
    };
    const summarizeLinks = () => [...document.querySelectorAll('a[href]')]
      .filter(visible)
      .slice(0, maxItems)
      .map((element) => ({
        selector: selectorFor(element),
        text: labelFor(element),
        href: element.href,
        target: element.getAttribute('target') || undefined,
      }));
    const summarizeField = (element) => {
      const tag = element.tagName.toLowerCase();
      const type = element.getAttribute('type') || (tag === 'select' ? 'select' : tag);
      const summary = {
        selector: selectorFor(element),
        label: labelFor(element),
        tag,
        type,
        name: element.getAttribute('name') || undefined,
        placeholder: element.getAttribute('placeholder') || undefined,
        required: element.required || undefined,
        disabled: element.disabled || element.getAttribute('aria-disabled') === 'true' || undefined,
      };
      if (['checkbox', 'radio'].includes(type)) summary.checked = element.checked;
      else if (type === 'password') summary.value = element.value ? '[password]' : undefined;
      else summary.value = compact(element.value, 80);
      if (tag === 'select') {
        summary.multiple = element.multiple || undefined;
        summary.options = [...element.options].slice(0, 20).map((option) => ({
          label: compact(option.label || option.textContent, 80),
          value: option.value,
          selected: option.selected || undefined,
        }));
      }
      return summary;
    };
    const summarizeButton = (element) => ({
      selector: selectorFor(element),
      text: labelFor(element),
      tag: element.tagName.toLowerCase(),
      type: element.getAttribute('type') || element.getAttribute('role') || undefined,
      disabled: element.disabled || element.getAttribute('aria-disabled') === 'true' || undefined,
    });
    const forms = [...document.querySelectorAll('form')]
      .map((form) => ({
        selector: selectorFor(form),
        method: (form.getAttribute('method') || 'get').toUpperCase(),
        action: form.getAttribute('action') || undefined,
        fields: [...form.querySelectorAll(fieldSelector)].filter(visible).slice(0, maxFormItems).map(summarizeField),
        buttons: [...form.querySelectorAll(buttonSelector)].filter(visible).slice(0, maxFormItems).map(summarizeButton),
      }))
      .filter((form) => form.fields.length || form.buttons.length)
      .slice(0, 12);
    const looseFields = [...document.querySelectorAll(fieldSelector)].filter((element) => visible(element) && !element.closest('form'));
    const looseButtons = [...document.querySelectorAll(buttonSelector)].filter((element) => visible(element) && !element.closest('form'));
    if (looseFields.length || looseButtons.length) {
      forms.push({
        selector: 'body',
        fields: looseFields.slice(0, maxFormItems).map(summarizeField),
        buttons: looseButtons.slice(0, maxFormItems).map(summarizeButton),
      });
    }
    return {
      links: summarizeLinks(),
      forms,
      buttons: [...document.querySelectorAll(buttonSelector)].filter(visible).slice(0, maxItems).map(summarizeButton),
    };
  }).catch(() => ({ links: [], forms: [], buttons: [] }));
}
