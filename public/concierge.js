'use strict';
// The concierge chat panel. Answers stream in from /api/concierge, where Claude writes them.
(() => {
  const { el, icon, $, $$ } = window.Zephyr;
  const panel = $('#concierge-panel');
  if (!panel) return;
  const launcher = $('.concierge-launcher');
  const log = $('[data-concierge-log]');
  const form = $('[data-concierge-form]');
  const input = form.elements.question;
  const resetButton = $('[data-concierge-reset]');
  const welcome = $('.concierge-welcome');

  const STORAGE_KEY = 'zephyr-concierge-v1';
  const MAX_TURNS = 24;
  let messages = [];
  let busy = false;
  let opener = null;

  // The conversation stays in this browser tab so it survives moving between pages.
  try {
    const stored = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '[]');
    if (Array.isArray(stored)) {
      messages = stored.filter(
        (message) =>
          ['user', 'assistant'].includes(message?.role) && typeof message.content === 'string',
      );
    }
  } catch {
    // Private browsing or blocked storage: the conversation lasts for this page only.
  }
  const persist = () => {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-MAX_TURNS)));
    } catch {
      // See above.
    }
  };

  // ---- Rendering answers: paragraphs, bold, italics, lists and links only ----

  function safeLink(href) {
    if (/^\/(?!\/)/.test(href)) return { href, external: false };
    try {
      const url = new URL(href);
      if (url.protocol === 'https:' || url.protocol === 'http:')
        return { href: url.href, external: true };
    } catch {
      // Not a link we will follow.
    }
    return null;
  }

  function anchor(label, href) {
    const target = safeLink(href);
    if (!target) return document.createTextNode(label);
    const link = el('a', label);
    link.href = target.href;
    if (target.external) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    return link;
  }

  const INLINE =
    /\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|\[([^\]]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"])/g;

  function inline(text) {
    const fragment = document.createDocumentFragment();
    let last = 0;
    for (const match of text.matchAll(INLINE)) {
      fragment.append(text.slice(last, match.index));
      if (match[1] !== undefined) {
        const strong = el('strong');
        strong.append(inline(match[1]));
        fragment.append(strong);
      } else if (match[2] !== undefined) fragment.append(el('em', match[2]));
      else if (match[3] !== undefined) fragment.append(anchor(match[3], match[4]));
      else
        fragment.append(
          anchor(match[5].replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), match[5]),
        );
      last = match.index + match[0].length;
    }
    fragment.append(text.slice(last));
    return fragment;
  }

  function renderMarkdown(target, text) {
    target.replaceChildren();
    let list = null;
    let paragraph = [];
    const flush = () => {
      if (!paragraph.length) return;
      const p = el('p');
      paragraph.forEach((line, index) => {
        if (index) p.append(document.createElement('br'));
        p.append(inline(line));
      });
      target.append(p);
      paragraph = [];
    };
    for (const raw of text.split('\n')) {
      const line = raw.trim();
      const bullet = /^(?:[-*•]|\d{1,2}[.)])\s+(.*)$/.exec(line);
      const heading = /^#{1,6}\s+(.*)$/.exec(line);
      if (bullet) {
        flush();
        const ordered = /^\d/.test(line);
        if (!list || (list.tagName === 'OL') !== ordered) {
          list = document.createElement(ordered ? 'ol' : 'ul');
          target.append(list);
        }
        const item = el('li');
        item.append(inline(bullet[1]));
        list.append(item);
        continue;
      }
      list = null;
      if (!line) flush();
      else if (heading) {
        flush();
        const p = el('p');
        const strong = el('strong');
        strong.append(inline(heading[1]));
        p.append(strong);
        target.append(p);
      } else paragraph.push(line);
    }
    flush();
  }

  function bubble(role, text = '') {
    const item = el('div', '', 'concierge-message ' + role);
    if (role === 'assistant') renderMarkdown(item, text);
    else item.textContent = text;
    log.append(item);
    return item;
  }

  const scrollDown = () => {
    log.scrollTop = log.scrollHeight;
  };

  function renderAll() {
    for (const node of $$('.concierge-message, .concierge-notice')) node.remove();
    welcome.hidden = messages.length > 0;
    resetButton.hidden = messages.length === 0;
    for (const message of messages) bubble(message.role, message.content);
    scrollDown();
  }

  function notice(text) {
    log.append(el('p', text, 'concierge-notice'));
    scrollDown();
  }

  // ---- Opening and closing ----

  function open(question) {
    if (panel.hidden) {
      opener = document.activeElement;
      panel.hidden = false;
      launcher.setAttribute('aria-expanded', 'true');
      document.body.classList.add('concierge-open');
      renderAll();
    }
    if (question) ask(question);
    else input.focus({ preventScroll: true });
  }

  function close() {
    if (panel.hidden) return;
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('concierge-open');
    if (opener?.isConnected) opener.focus({ preventScroll: true });
  }

  // ---- Asking ----

  /** Reads the server's event stream, calling handle(event, data) for each event. */
  async function readEvents(response, handle) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const event = /^event: (.*)$/m.exec(frame)?.[1];
        const data = /^data: (.*)$/m.exec(frame)?.[1];
        if (event && data) handle(event, JSON.parse(data));
      }
    }
  }

  async function ask(question) {
    const text = question.trim();
    if (!text || busy) return;
    busy = true;
    form.classList.add('busy');
    welcome.hidden = true;
    resetButton.hidden = false;
    messages.push({ role: 'user', content: text });
    persist();
    bubble('user', text);
    const answer = bubble('assistant');
    answer.classList.add('thinking');
    answer.append(el('span'), el('span'), el('span'));
    answer.setAttribute('aria-label', 'The concierge is writing');
    scrollDown();

    let reply = '';
    let frame = 0;
    const paint = () => {
      frame = 0;
      const pinned = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
      renderMarkdown(answer, reply);
      if (pinned) scrollDown();
    };
    try {
      const response = await fetch('/api/concierge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: messages.slice(-MAX_TURNS) }),
      });
      if (!response.ok || !response.body) {
        const problem = await response.json().catch(() => ({}));
        throw new Error(
          problem.error || 'The concierge could not answer just now. Please try again in a moment.',
        );
      }
      await readEvents(response, (event, data) => {
        if (event === 'delta') {
          if (!reply) {
            answer.classList.remove('thinking');
            answer.removeAttribute('aria-label');
          }
          reply += data.text;
          frame ||= requestAnimationFrame(paint);
        } else if (event === 'notice' || event === 'error') {
          notice(data.text);
        }
      });
    } catch (error) {
      notice(
        error.message || 'The concierge could not answer just now. Please try again in a moment.',
      );
    }
    cancelAnimationFrame(frame);
    if (reply.trim()) {
      renderMarkdown(answer, reply);
      answer.classList.remove('thinking');
      messages.push({ role: 'assistant', content: reply.trim() });
    } else {
      // Nothing came back: drop the empty bubble and let the question be asked again.
      answer.remove();
      messages.pop();
    }
    persist();
    busy = false;
    form.classList.remove('busy');
    scrollDown();
    if (!panel.hidden) input.focus({ preventScroll: true });
  }

  const autosize = () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 132) + 'px';
  };
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', (event) => {
    // Enter sends on a keyboard; on a phone it makes a new line and the button sends.
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.isComposing &&
      !matchMedia('(pointer: coarse)').matches
    ) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const question = input.value;
    if (!question.trim() || busy) return;
    input.value = '';
    autosize();
    ask(question);
  });

  resetButton.addEventListener('click', () => {
    if (busy) return;
    messages = [];
    persist();
    renderAll();
    input.focus();
  });

  document.addEventListener('click', (event) => {
    const prompt = event.target.closest('[data-concierge-prompt]');
    if (prompt) return ask(prompt.textContent);
    const openButton = event.target.closest('[data-concierge-open]');
    if (openButton) {
      event.preventDefault();
      return open(openButton.dataset.conciergeAsk);
    }
    if (event.target.closest('[data-concierge-close]')) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden && !$$('dialog[open]').length) close();
  });

  launcher.setAttribute('aria-expanded', 'false');
  launcher.classList.add('ready');
})();
