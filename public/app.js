'use strict';
(() => {
  const data = window.ZEPHYR_DATA || { photos: [], places: [], units: [] },
    $ = (s) => document.querySelector(s),
    $$ = (s) => Array.from(document.querySelectorAll(s));
  const byId = new Map(data.places.map((p) => [p.id, p])),
    photoById = new Map(data.photos.map((p) => [p.id, p]));
  const icon = (name) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '/icons.svg#' + name);
    svg.append(use);
    return svg;
  };
  const el = (tag, text = '', className = '') => {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const storageKey = 'zephyr-rentals-favorites-v1';
  let saved = new Set(),
    storageWorks = true;
  try {
    const previous = JSON.parse(localStorage.getItem(storageKey) || '[]');
    if (Array.isArray(previous))
      saved = new Set(previous.filter((id) => byId.has(id)).slice(0, 50));
  } catch {
    storageWorks = false;
  }
  let toastTimer;
  function toast(text) {
    const area = $('.toast');
    area.textContent = text;
    area.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => area.classList.remove('visible'), 2800);
  }
  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...saved]));
      storageWorks = true;
    } catch {
      storageWorks = false;
    }
  }
  function updateSavedUI() {
    for (const button of $$('[data-save]')) {
      const active = saved.has(button.dataset.save),
        place = byId.get(button.dataset.save);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute(
        'aria-label',
        (active ? 'Remove ' : 'Save ') +
          (place?.name || 'place') +
          (active ? ' from saved places' : ''),
      );
    }
    for (const count of $$('.saved-count')) {
      count.textContent = saved.size;
      if (count.closest('.nav-saved')) count.hidden = saved.size === 0;
    }
    if ($('#saved-dialog').open) renderSaved();
    if (currentFilter === 'saved') filterPlaces();
  }
  function toggleSaved(id) {
    if (!byId.has(id)) return;
    const name = byId.get(id).name;
    if (saved.has(id)) {
      saved.delete(id);
      toast('Removed ' + name + ' from your little list.');
    } else {
      saved.add(id);
      toast(name + ' saved' + (storageWorks ? ' in this browser.' : ' for this visit.'));
    }
    persist();
    updateSavedUI();
  }
  const focusOrigins = new Map();
  function openDialog(dialog) {
    focusOrigins.set(dialog, document.activeElement);
    if (!dialog.open) dialog.showModal();
    document.body.classList.add('dialog-open');
  }
  function closeDialog(dialog) {
    if (dialog?.open) dialog.close();
  }
  for (const dialog of $$('dialog')) {
    dialog.addEventListener('close', () => {
      if (!$$('dialog[open]').length) document.body.classList.remove('dialog-open');
      const origin = focusOrigins.get(dialog);
      if (origin?.isConnected) origin.focus({ preventScroll: true });
    });
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      if (
        event.clientX < r.left ||
        event.clientX > r.right ||
        event.clientY < r.top ||
        event.clientY > r.bottom
      )
        closeDialog(dialog);
    });
  }
  const menu = $('.menu-toggle'),
    nav = $('#main-navigation');
  menu?.addEventListener('click', () => {
    const open = menu.getAttribute('aria-expanded') !== 'true';
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    nav.classList.toggle('open', open);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && nav?.classList.contains('open')) {
      nav.classList.remove('open');
      menu.setAttribute('aria-expanded', 'false');
      menu.setAttribute('aria-label', 'Open navigation');
      menu.focus();
    }
  });
  document.addEventListener('click', (event) => {
    if (nav?.classList.contains('open') && !event.target.closest('.site-header')) {
      nav.classList.remove('open');
      menu.setAttribute('aria-expanded', 'false');
      menu.setAttribute('aria-label', 'Open navigation');
    }
  });
  let currentFilter = 'all';
  function filterPlaces() {
    const search = ($('#place-search')?.value || '').trim().toLocaleLowerCase(),
      cards = $$('[data-directory] .place-card');
    if (!cards.length) return;
    let count = 0;
    for (const card of cards) {
      const match =
        (currentFilter === 'all' ||
          (currentFilter === 'saved'
            ? saved.has(card.dataset.place)
            : card.dataset.category === currentFilter)) &&
        card.dataset.search.toLocaleLowerCase().includes(search);
      card.hidden = !match;
      if (match) count++;
    }
    $('.result-count').textContent =
      count +
      ' ' +
      (count === 1 ? 'place' : 'places') +
      (currentFilter === 'saved' ? ' in your little list' : ' to discover');
    $('.empty-state').hidden = count !== 0;
  }
  $('#place-search')?.addEventListener('input', filterPlaces);
  function setFilter(value) {
    currentFilter = value;
    for (const b of $$('[data-filter]'))
      b.setAttribute('aria-pressed', String(b.dataset.filter === value));
    filterPlaces();
  }
  function renderSaved() {
    const list = $('#saved-list');
    list.replaceChildren();
    if (!saved.size) {
      const empty = el('div', '', 'saved-empty');
      empty.append(
        icon('heart'),
        el('h3', 'Keep your favorites together.'),
        el(
          'p',
          'Tap a heart in the local guide to keep a place here. Your own little list, ready when you are.',
        ),
      );
      list.append(empty);
    } else
      for (const id of saved) {
        const place = byId.get(id);
        if (!place) continue;
        const row = el('article', '', 'saved-row'),
          image = el('img');
        image.src = place.image;
        image.alt = place.imageAlt;
        const copy = el('div');
        copy.append(el('h3', place.name));
        const website = el('a', 'Website ↗');
        website.href = place.url;
        website.target = '_blank';
        website.rel = 'noopener noreferrer';
        const map = el('a', 'Map ↗');
        map.href =
          'https://maps.apple.com/?q=' +
          encodeURIComponent(place.map || place.name + ' ' + (place.area || 'Scottsdale'));
        map.target = '_blank';
        map.rel = 'noopener noreferrer';
        copy.append(website, map);
        const remove = el('button', '', 'circle-button');
        remove.type = 'button';
        remove.dataset.save = id;
        remove.setAttribute('aria-label', 'Remove ' + place.name + ' from saved places');
        remove.append(icon('close'));
        row.append(image, copy, remove);
        list.append(row);
      }
    $('#export-favorites').disabled = saved.size === 0;
    $('#saved-status').textContent = storageWorks
      ? 'Saved on this browser. Nothing is sent to Zephyr.'
      : 'Browser storage is unavailable. Your list is kept for this page only.';
  }
  function exportFavorites() {
    const places = [...saved].map((id) => byId.get(id)).filter(Boolean);
    if (!places.length) return;
    const escape = (s) => s.replace(/[\[\]]/g, '');
    const text =
      '# My little Scottsdale list\n\nSaved with Zephyr Rentals · Old Town Lofts\n\n' +
      places
        .map(
          (p) =>
            '## ' +
            p.name +
            '\n\n' +
            p.description +
            '\n\nWebsite: ' +
            p.url +
            '\nMap: https://maps.apple.com/?q=' +
            encodeURIComponent(p.map || p.name + ' ' + (p.area || 'Scottsdale')) +
            '\n',
        )
        .join('\n') +
      '\nCheck current hours, menus, events, and locations before visiting.\n\nYour stay: https://zephyr.rentals\n';
    const blob = new Blob([text], { type: 'text/markdown;charset=utf-8' }),
      url = URL.createObjectURL(blob),
      link = el('a');
    link.href = url;
    link.download = 'My-little-Scottsdale-list.md';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('#saved-status').textContent =
      'Your list is ready as a Markdown file. Keep it with your travel plans.';
  }
  $('#export-favorites')?.addEventListener('click', exportFavorites);
  let galleryUnit = 1,
    galleryCategory = 'all',
    activePhotos = [],
    lightboxIndex = 0;
  const categoryLabels = {
    all: 'All photos',
    living: 'Living & dining',
    bedrooms: 'Bedrooms',
    kitchen: 'Kitchen',
    bathrooms: 'Bathrooms',
    workspace: 'Workspace',
    outdoor: 'Patio & entrance',
    laundry: 'Laundry',
    storage: 'Storage',
    exterior: 'Building & parking',
    neighborhood: 'Neighborhood',
  };
  function galleryPhotos() {
    const source = data.photos.filter((p) => p.unit === galleryUnit);
    const curated = data.units.find((u) => u.id === galleryUnit)?.featured || [4, 114, 128, 12];
    return source.sort((a, b) => {
      const ai = curated.indexOf(a.id),
        bi = curated.indexOf(b.id);
      if (ai !== -1 || bi !== -1) return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
      return a.id - b.id;
    });
  }
  function renderGallery() {
    const source = galleryPhotos();
    $('#gallery-title').textContent = galleryUnit
      ? 'A closer look at Loft ' + ['', 'One', 'Two', 'Three'][galleryUnit] + '.'
      : 'Around your little corner.';
    for (const b of $$('[data-gallery-unit]'))
      b.setAttribute('aria-pressed', String(Number(b.dataset.galleryUnit) === galleryUnit));
    const categories = $('#gallery-categories');
    categories.replaceChildren();
    for (const group of ['all', ...new Set(source.map((p) => p.category))]) {
      const count =
        group === 'all' ? source.length : source.filter((p) => p.category === group).length;
      const b = el('button', categoryLabels[group] + ' · ' + count);
      b.type = 'button';
      b.dataset.galleryCategory = group;
      b.setAttribute('aria-pressed', String(group === galleryCategory));
      categories.append(b);
    }
    activePhotos = source.filter(
      (p) => galleryCategory === 'all' || p.category === galleryCategory,
    );
    const grid = $('#gallery-grid');
    grid.replaceChildren();
    for (const p of activePhotos) {
      const button = el('button');
      button.type = 'button';
      button.dataset.lightboxPhoto = p.id;
      button.setAttribute('aria-label', 'Open photo: ' + p.alt);
      const image = el('img');
      image.src = p.thumb;
      image.alt = p.alt;
      image.loading = 'lazy';
      image.width = 540;
      image.height = 360;
      button.append(image, el('span', categoryLabels[p.category] || p.category));
      grid.append(button);
    }
  }
  function openGallery(unit, startPhoto) {
    galleryUnit = [0, 1, 2, 3].includes(Number(unit)) ? Number(unit) : 1;
    galleryCategory = 'all';
    renderGallery();
    openDialog($('#gallery-dialog'));
    if (startPhoto) openLightbox(Number(startPhoto));
  }
  function renderLightbox() {
    const p = activePhotos[lightboxIndex];
    if (!p) return;
    $('#lightbox-image').src = p.src;
    $('#lightbox-image').alt = p.alt;
    $('#lightbox-caption').textContent = p.alt;
    $('.lightbox-count').textContent = lightboxIndex + 1 + ' / ' + activePhotos.length;
    const next = activePhotos[(lightboxIndex + 1) % activePhotos.length];
    if (next) {
      const preload = new Image();
      preload.src = next.src;
    }
  }
  function openLightbox(id) {
    if (!activePhotos.some((p) => p.id === id)) activePhotos = data.photos;
    lightboxIndex = activePhotos.findIndex((p) => p.id === id);
    if (lightboxIndex < 0) return;
    renderLightbox();
    openDialog($('#lightbox-dialog'));
  }
  function photoStep(delta) {
    lightboxIndex = (lightboxIndex + delta + activePhotos.length) % activePhotos.length;
    renderLightbox();
  }
  document.addEventListener('keydown', (event) => {
    if (!$('#lightbox-dialog').open) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      photoStep(event.key === 'ArrowRight' ? 1 : -1);
    }
  });
  let touchStart = null;
  $('#lightbox-image').addEventListener(
    'touchstart',
    (event) => {
      touchStart = event.touches.length === 1 ? event.touches[0].clientX : null;
    },
    { passive: true },
  );
  $('#lightbox-image').addEventListener(
    'touchend',
    (event) => {
      if (touchStart === null) return;
      const difference = event.changedTouches[0].clientX - touchStart;
      if (Math.abs(difference) > 55) photoStep(difference < 0 ? 1 : -1);
      touchStart = null;
    },
    { passive: true },
  );
  document.addEventListener('click', (event) => {
    const savedButton = event.target.closest('[data-save]');
    if (savedButton) {
      event.preventDefault();
      toggleSaved(savedButton.dataset.save);
      return;
    }
    const opener = event.target.closest('[data-open-saved]');
    if (opener) {
      renderSaved();
      openDialog($('#saved-dialog'));
      return;
    }
    const close = event.target.closest('[data-close-dialog]');
    if (close) {
      closeDialog(close.closest('dialog'));
      return;
    }
    const gallery = event.target.closest('[data-gallery]');
    if (gallery) {
      event.preventDefault();
      openGallery(gallery.dataset.gallery, gallery.dataset.startPhoto);
      return;
    }
    const unit = event.target.closest('[data-gallery-unit]');
    if (unit) {
      galleryUnit = Number(unit.dataset.galleryUnit);
      galleryCategory = 'all';
      renderGallery();
      return;
    }
    const category = event.target.closest('[data-gallery-category]');
    if (category) {
      galleryCategory = category.dataset.galleryCategory;
      renderGallery();
      return;
    }
    const lightbox = event.target.closest('[data-lightbox-photo]');
    if (lightbox) {
      event.preventDefault();
      openLightbox(Number(lightbox.dataset.lightboxPhoto));
      return;
    }
    const step = event.target.closest('[data-photo-step]');
    if (step) {
      photoStep(Number(step.dataset.photoStep));
      return;
    }
    const filter = event.target.closest('[data-filter]');
    if (filter) {
      setFilter(filter.dataset.filter);
      return;
    }
    if (event.target.closest('[data-reset-filters]')) {
      if ($('#place-search')) $('#place-search').value = '';
      setFilter('all');
    }
  });
  const today = () =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Phoenix',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  function tomorrow(value) {
    const d = new Date(value + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  }
  for (const form of $$('[data-booking-form]')) {
    const checkIn = form.elements.checkIn,
      checkOut = form.elements.checkOut,
      feedback = form.querySelector('.form-feedback');
    checkIn.min = today();
    checkOut.min = tomorrow(today());
    checkIn.addEventListener('change', () => {
      if (checkIn.value) {
        checkOut.min = tomorrow(checkIn.value);
        if (checkOut.value && checkOut.value <= checkIn.value) checkOut.value = '';
      }
      feedback.textContent = '';
    });
    checkOut.addEventListener('change', () => {
      feedback.textContent = '';
    });
    form.addEventListener('submit', (event) => {
      let message = '';
      if (Boolean(checkIn.value) !== Boolean(checkOut.value))
        message = 'Choose both check-in and check-out dates, or leave both open to explore.';
      else if (checkIn.value && checkIn.value < today())
        message = 'Choose a check-in date from today onward.';
      else if (checkIn.value && checkOut.value <= checkIn.value)
        message = 'Check-out needs to be after check-in.';
      if (message) {
        event.preventDefault();
        feedback.textContent = message;
        (checkIn.value && !checkOut.value ? checkOut : checkIn).focus();
      } else feedback.textContent = 'Opening live availability with your Zephyr hosts…';
    });
  }
  const params = new URLSearchParams(location.search);
  if ($('#booking-unit') && ['1', '2', '3'].includes(params.get('unit')))
    $('#booking-unit').value = params.get('unit');
  for (const form of $$('[data-booking-form]'))
    for (const name of ['checkIn', 'checkOut']) {
      const value = params.get(name);
      if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) form.elements[name].value = value;
    }
  if (location.pathname.replace(/\/$/, '') === '/gallery' && params.has('unit'))
    openGallery(params.get('unit'), params.get('photo'));
  updateSavedUI();
  filterPlaces();
  document.addEventListener(
    'error',
    (event) => {
      if (event.target.tagName === 'IMG') event.target.classList.add('image-error');
    },
    true,
  );

  // ---- Shared helpers for the account, lounge, journal and concierge scripts ----

  /** Calls this site's JSON API. Rejects with an Error carrying the server's message. */
  async function api(path, { method = 'GET', body } = {}) {
    let response;
    try {
      response = await fetch(path, {
        method,
        headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'same-origin',
      });
    } catch {
      throw Object.assign(
        new Error('We could not reach Zephyr. Check your connection and try again.'),
        {
          status: 0,
        },
      );
    }
    const result = response.status === 204 ? {} : await response.json().catch(() => ({}));
    if (!response.ok) {
      throw Object.assign(new Error(result.error || 'Something went wrong. Please try again.'), {
        status: response.status,
        field: result.field,
      });
    }
    return result;
  }

  // The server sets this cookie at sign-in, so visitors without an account never trigger a lookup.
  const hasAccountHint = () => /(?:^|;\s*)zr_guest=1/.test(document.cookie);
  const me = hasAccountHint()
    ? api('/api/me')
        .then((result) => result.user)
        .catch(() => null)
    : Promise.resolve(null);

  window.Zephyr = { api, me, icon, el, toast, $, $$ };

  me.then((user) => {
    if (!user) return;
    for (const link of $$('[data-account-link]')) {
      link.href = '/account';
      link.setAttribute('aria-label', 'Your guest account, signed in as ' + user.name);
      link.classList.add('signed-in');
      const name = link.querySelector('[data-account-name]');
      name.textContent = user.name.trim().charAt(0).toUpperCase();
      name.hidden = false;
    }
  });

  // ---- Home page: today's edition of the journal ----

  const todayStrip = $('[data-today]');
  if (todayStrip) {
    const shortDay = (day, options) =>
      new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(
        new Date(day + 'T12:00:00Z'),
      );
    api('/api/journal/today')
      .then(({ edition, weather }) => {
        if (!edition) return;
        $('[data-today-date]').textContent = shortDay(edition.date, {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
        }).toUpperCase();
        $('[data-today-headline]').textContent = edition.headline;
        $('[data-today-dek]').textContent = edition.dek;
        const list = $('[data-today-list]');
        if (weather?.[0]) {
          const item = el('li', '', 'today-weather');
          item.append(
            icon(weather[0].daytime ? 'sun' : 'moon'),
            el('strong', weather[0].temperature + '°'),
            el('span', weather[0].name + ' · ' + weather[0].summary),
          );
          list.append(item);
        }
        for (const pick of edition.today) {
          const item = el('li');
          const link = el('a');
          link.href = '/journal';
          link.append(
            el('small', pick.when || 'Today'),
            el('strong', pick.title),
            el('span', pick.where),
          );
          item.append(link);
          list.append(item);
        }
        for (const event of edition.events.slice(0, Math.max(0, 3 - edition.today.length))) {
          const item = el('li');
          const link = el('a');
          link.href = '/journal/calendar#' + event.id;
          link.append(
            el('small', shortDay(event.day, { weekday: 'short', month: 'short', day: 'numeric' })),
            el('strong', event.title),
            el('span', event.venue),
          );
          item.append(link);
          list.append(item);
        }
        todayStrip.hidden = false;
      })
      .catch(() => {});
  }
})();
