'use strict';
// The guest lounge: a group chat for signed-in guests, updated live over server-sent events.
(() => {
  const { api, me, el, icon, toast, $ } = window.Zephyr;
  const room = $('[data-lounge-room]');
  if (!room) return;
  const welcome = $('[data-lounge-welcome]');
  const log = $('[data-lounge-log]');
  const list = $('[data-lounge-messages]');
  const empty = $('[data-lounge-empty]');
  const earlier = $('[data-lounge-earlier]');
  const jump = $('[data-lounge-jump]');
  const online = $('[data-lounge-online]');
  const form = $('[data-lounge-form]');
  const input = form.elements.body;
  const feedback = $('[data-lounge-feedback]');

  const LOFTS = { 1: 'Loft One', 2: 'Loft Two', 3: 'Loft Three' };
  const KINDS = { 'heads-up': 'Heads-up', question: 'Question', tip: 'Local tip' };
  const baseTitle = document.title;
  const seen = new Set();
  let user = null;
  let oldestId = null;
  let newestId = 0;
  let unread = 0;
  let lastDay = '';

  const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });
  const dayFormat = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const dayKey = (date) => date.toDateString();

  function dayLabel(date) {
    const today = new Date();
    const yesterday = new Date(today.getTime() - 86_400_000);
    if (dayKey(date) === dayKey(today)) return 'Today';
    if (dayKey(date) === dayKey(yesterday)) return 'Yesterday';
    return dayFormat.format(date);
  }

  const initials = (name) =>
    name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('');

  /** Message text with web links made clickable. Everything else stays plain text. */
  function richText(text) {
    const paragraph = el('p', '', 'lounge-body');
    let last = 0;
    for (const match of text.matchAll(/https?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/g)) {
      paragraph.append(text.slice(last, match.index));
      const link = el('a', match[0].replace(/^https?:\/\/(www\.)?/, ''));
      link.href = match[0];
      link.target = '_blank';
      link.rel = 'noopener noreferrer nofollow';
      paragraph.append(link);
      last = match.index + match[0].length;
    }
    paragraph.append(text.slice(last));
    return paragraph;
  }

  function messageElement(message) {
    const created = new Date(message.createdAt);
    const mine = message.author.id === user.id;
    const item = el(
      'li',
      '',
      'lounge-message' +
        (mine ? ' mine' : '') +
        (message.kind !== 'chat' ? ' kind-' + message.kind : ''),
    );
    item.dataset.id = message.id;
    item.dataset.day = dayKey(created);

    const avatar = el('span', initials(message.author.name), 'lounge-avatar');
    avatar.dataset.tone = String(message.author.id % 6);
    avatar.setAttribute('aria-hidden', 'true');

    const header = el('p', '', 'lounge-meta');
    header.append(el('strong', message.author.name));
    if (message.author.role === 'host') header.append(el('span', 'Host', 'lounge-badge host'));
    else if (LOFTS[message.author.unit])
      header.append(el('span', LOFTS[message.author.unit], 'lounge-badge'));
    const time = el('time', timeFormat.format(created));
    time.dateTime = created.toISOString();
    header.append(time);

    const content = el('div', '', 'lounge-content');
    content.append(header);
    if (KINDS[message.kind]) content.append(el('span', KINDS[message.kind], 'lounge-kind'));
    content.append(richText(message.body));

    if (mine || user.role === 'host') {
      const remove = el('button', '', 'lounge-remove');
      remove.type = 'button';
      remove.setAttribute('aria-label', 'Remove this message');
      remove.append(icon('trash'));
      remove.addEventListener('click', async () => {
        if (!confirm('Remove this message from the lounge?')) return;
        try {
          await api('/api/lounge/messages/' + message.id, { method: 'DELETE' });
          removeMessage(message.id);
        } catch (error) {
          toast(error.message);
        }
      });
      content.append(remove);
    }
    item.append(avatar, content);
    return item;
  }

  const daySeparator = (date) => {
    const item = el('li', dayLabel(date), 'lounge-day');
    item.dataset.separator = dayKey(date);
    return item;
  };

  const nearBottom = () => log.scrollHeight - log.scrollTop - log.clientHeight < 120;
  const scrollToEnd = () => {
    log.scrollTop = log.scrollHeight;
    jump.hidden = true;
  };

  function appendMessage(message, { announce = false } = {}) {
    if (seen.has(message.id)) return;
    seen.add(message.id);
    const created = new Date(message.createdAt);
    const pinned = nearBottom();
    if (dayKey(created) !== lastDay) {
      lastDay = dayKey(created);
      list.append(daySeparator(created));
    }
    list.append(messageElement(message));
    newestId = Math.max(newestId, message.id);
    empty.hidden = true;
    if (pinned || message.author.id === user.id) scrollToEnd();
    else if (announce) jump.hidden = false;
    if (announce && document.hidden && message.author.id !== user.id) {
      unread += 1;
      document.title = `(${unread}) ${baseTitle}`;
    }
  }

  function prependMessages(messages) {
    const before = log.scrollHeight;
    const fragment = document.createDocumentFragment();
    let day = '';
    for (const message of messages) {
      if (seen.has(message.id)) continue;
      seen.add(message.id);
      const created = new Date(message.createdAt);
      if (dayKey(created) !== day) {
        day = dayKey(created);
        fragment.append(daySeparator(created));
      }
      fragment.append(messageElement(message));
    }
    // The first separator already on the page may now repeat the last day we added.
    const firstExisting = list.querySelector('.lounge-day');
    if (firstExisting?.dataset.separator === day) firstExisting.remove();
    list.prepend(fragment);
    log.scrollTop += log.scrollHeight - before;
  }

  function removeMessage(id) {
    const item = list.querySelector(`[data-id="${Number(id)}"]`);
    if (!item) return;
    const previous = item.previousElementSibling;
    const next = item.nextElementSibling;
    item.remove();
    // Drop a day heading left with no messages under it.
    if (
      previous?.classList.contains('lounge-day') &&
      (!next || next.classList.contains('lounge-day'))
    ) {
      if (previous.dataset.separator === lastDay) lastDay = '';
      previous.remove();
    }
    empty.hidden = Boolean(list.querySelector('.lounge-message'));
  }

  function showPresence(count) {
    online.replaceChildren(icon('dot'), count > 1 ? `${count} guests here now` : 'You’re here');
    online.classList.add('live');
  }

  async function loadLatest() {
    const result = await api('/api/lounge/messages');
    for (const message of result.messages) appendMessage(message);
    if (oldestId === null) {
      oldestId = result.messages[0]?.id ?? null;
      earlier.hidden = !result.hasMore;
    }
    empty.hidden = Boolean(list.querySelector('.lounge-message'));
    showPresence(Math.max(1, result.online));
    scrollToEnd();
  }

  function listen() {
    const source = new EventSource('/api/lounge/stream');
    let dropped = false;
    source.addEventListener('message', (event) =>
      appendMessage(JSON.parse(event.data), { announce: true }),
    );
    source.addEventListener('remove', (event) => removeMessage(JSON.parse(event.data).id));
    source.addEventListener('presence', (event) => showPresence(JSON.parse(event.data).online));
    source.addEventListener('open', () => {
      // After a dropped connection, fetch anything posted while we were away.
      if (dropped) loadLatest().catch(() => {});
      dropped = false;
    });
    source.addEventListener('error', () => {
      dropped = true;
      online.replaceChildren(icon('dot'), 'Reconnecting…');
      online.classList.remove('live');
    });
  }

  earlier.addEventListener('click', async () => {
    earlier.disabled = true;
    try {
      const result = await api('/api/lounge/messages?before=' + oldestId);
      prependMessages(result.messages);
      oldestId = result.messages[0]?.id ?? oldestId;
      earlier.hidden = !result.hasMore;
    } catch (error) {
      toast(error.message);
    }
    earlier.disabled = false;
  });

  jump.addEventListener('click', scrollToEnd);
  log.addEventListener('scroll', () => {
    if (nearBottom()) jump.hidden = true;
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      unread = 0;
      document.title = baseTitle;
    }
  });

  const autosize = () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 160) + 'px';
  };
  input.addEventListener('input', autosize);
  input.addEventListener('keydown', (event) => {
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

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const body = input.value.trim();
    if (!body) return;
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    feedback.textContent = '';
    try {
      const result = await api('/api/lounge/messages', {
        method: 'POST',
        body: { body, kind: form.elements.kind.value },
      });
      appendMessage(result.message);
      input.value = '';
      form.elements.kind.value = 'chat';
      autosize();
    } catch (error) {
      if (error.status === 401) location.assign('/lounge/sign-in');
      feedback.textContent = error.message;
    }
    button.disabled = false;
    input.focus();
  });

  me.then(async (signedIn) => {
    if (!signedIn) return;
    user = signedIn;
    welcome.hidden = true;
    room.hidden = false;
    document.body.classList.add('lounge-active');
    $('[data-lounge-name]').textContent = user.name;
    try {
      await loadLatest();
      listen();
    } catch (error) {
      feedback.textContent = error.message;
    }
  });
})();
