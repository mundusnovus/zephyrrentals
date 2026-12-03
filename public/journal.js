'use strict';
// The event calendar: a month grid over the server-rendered event list, with
// day and category filters and "add to calendar" downloads.
(() => {
  const { el, $, $$ } = window.Zephyr;
  const root = $('[data-calendar]');
  const source = $('#journal-events');
  if (!root || !source) return;

  const data = JSON.parse(source.textContent);
  const events = new Map(data.events.map((event) => [event.id, event]));
  const grid = $('[data-calendar-grid]');
  const monthLabel = $('[data-calendar-month]');
  const heading = $('[data-calendar-heading]');
  const reset = $('[data-calendar-reset]');
  const emptyState = $('[data-calendar-empty]');
  const cards = $$('[data-event]');

  // Days are plain YYYY-MM-DD strings; arithmetic happens at noon UTC so nothing slips a day.
  const toDate = (day) => new Date(day + 'T12:00:00Z');
  const toDay = (date) => date.toISOString().slice(0, 10);
  const format = (day, options) =>
    new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(toDate(day));
  const firstOfMonth = (day) => day.slice(0, 8) + '01';
  const shiftMonth = (day, count) => {
    const date = toDate(firstOfMonth(day));
    date.setUTCMonth(date.getUTCMonth() + count);
    return toDay(date);
  };

  let month = firstOfMonth(data.from);
  let selectedDay = '';
  let category = 'all';

  const matchesCategory = (event) => category === 'all' || event.category === category;
  const eventsOn = (day) =>
    data.events.filter((event) => matchesCategory(event) && event.days.includes(day));

  function renderGrid() {
    monthLabel.textContent = format(month, { month: 'long', year: 'numeric' });
    grid.replaceChildren();
    const start = toDate(month);
    for (let blank = 0; blank < start.getUTCDay(); blank += 1)
      grid.append(el('span', '', 'calendar-blank'));
    for (
      const date = new Date(start);
      toDay(date).slice(0, 7) === month.slice(0, 7);
      date.setUTCDate(date.getUTCDate() + 1)
    ) {
      const day = toDay(date);
      const todays = eventsOn(day);
      const inRange = day >= data.from && day <= data.to;
      const cell = el('button', '', 'calendar-day');
      cell.type = 'button';
      cell.dataset.day = day;
      cell.disabled = !inRange || todays.length === 0;
      cell.setAttribute('aria-pressed', String(day === selectedDay));
      cell.setAttribute(
        'aria-label',
        format(day, { weekday: 'long', month: 'long', day: 'numeric' }) +
          (todays.length
            ? `, ${todays.length} ${todays.length === 1 ? 'event' : 'events'}`
            : ', nothing listed'),
      );
      if (day === data.from) cell.classList.add('today');
      cell.append(el('span', String(date.getUTCDate()), 'calendar-number'));
      if (todays.length) {
        const dots = el('span', '', 'calendar-dots');
        for (const event of todays.slice(0, 3)) {
          const dot = el('i');
          dot.dataset.tone = event.category;
          dots.append(dot);
        }
        if (todays.length > 3) dots.append(el('small', '+' + (todays.length - 3)));
        cell.append(dots);
      }
      grid.append(cell);
    }
    $('[data-calendar-step="-1"]').disabled = month <= firstOfMonth(data.from);
    $('[data-calendar-step="1"]').disabled = month >= firstOfMonth(data.to);
  }

  function renderList() {
    let shown = 0;
    for (const card of cards) {
      const event = events.get(card.dataset.event);
      const visible = matchesCategory(event) && (!selectedDay || event.days.includes(selectedDay));
      card.hidden = !visible;
      if (!visible) continue;
      shown += 1;
      // The date block shows the chosen day, or the next time the event happens.
      const day = selectedDay || event.days[0];
      const [monthPart, dayPart, weekday] = card.querySelector('[data-event-date]').children;
      monthPart.textContent = format(day, { month: 'short' }).toUpperCase();
      dayPart.textContent = format(day, { day: 'numeric' });
      weekday.textContent = format(day, { weekday: 'short' });
    }
    heading.textContent = selectedDay
      ? format(selectedDay, { weekday: 'long', month: 'long', day: 'numeric' })
      : 'Coming up';
    reset.hidden = !selectedDay;
    emptyState.hidden = shown > 0;
  }

  function render() {
    renderGrid();
    renderList();
  }

  // ---- Add to calendar: a small .ics file the phone or laptop calendar opens ----

  const compact = (day) => day.replaceAll('-', '');
  const nextDay = (day) => {
    const date = toDate(day);
    date.setUTCDate(date.getUTCDate() + 1);
    return toDay(date);
  };
  const escapeText = (value) =>
    String(value)
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/([,;])/g, '\\$1');
  /** Calendar files limit lines to 75 bytes; longer ones continue on a line starting with a space. */
  const fold = (line) => line.match(/.{1,70}/gu).join('\r\n ');

  function download(event) {
    const first = selectedDay && event.days.includes(selectedDay) ? selectedDay : event.days[0];
    const last = event.weekly ? first : event.days[event.days.length - 1];
    const details = [event.time, event.price, event.description, event.url]
      .filter(Boolean)
      .join('\n');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Zephyr Rentals//Event calendar//EN',
      'BEGIN:VEVENT',
      `UID:${event.id}-${compact(first)}@zephyr.rentals`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d{3}/g, '')}`,
      `DTSTART;VALUE=DATE:${compact(first)}`,
      `DTEND;VALUE=DATE:${compact(nextDay(last))}`,
      `SUMMARY:${escapeText(event.title)}`,
      `LOCATION:${escapeText([event.venue, event.area].filter(Boolean).join(', '))}`,
      `DESCRIPTION:${escapeText(details)}`,
      event.url ? `URL:${event.url}` : '',
      event.weekly
        ? `RRULE:FREQ=WEEKLY${event.endDate ? ';UNTIL=' + compact(event.endDate) : ''}`
        : '',
      'END:VEVENT',
      'END:VCALENDAR',
    ].filter(Boolean);
    const url = URL.createObjectURL(
      new Blob([lines.map(fold).join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' }),
    );
    const link = el('a');
    link.href = url;
    link.download = event.id + '.ics';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  root.addEventListener('click', (event) => {
    const dayButton = event.target.closest('[data-day]');
    if (dayButton) {
      selectedDay = selectedDay === dayButton.dataset.day ? '' : dayButton.dataset.day;
      render();
      if (selectedDay && matchMedia('(max-width: 1050px)').matches) {
        heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      return;
    }
    const step = event.target.closest('[data-calendar-step]');
    if (step) {
      month = shiftMonth(month, Number(step.dataset.calendarStep));
      renderGrid();
      return;
    }
    const filter = event.target.closest('[data-event-filter]');
    if (filter) {
      category = filter.dataset.eventFilter;
      for (const button of $$('[data-event-filter]')) {
        button.setAttribute('aria-pressed', String(button === filter));
      }
      render();
      return;
    }
    if (event.target.closest('[data-calendar-reset]')) {
      selectedDay = '';
      render();
      return;
    }
    const add = event.target.closest('[data-add-to-calendar]');
    if (add) download(events.get(add.dataset.addToCalendar));
  });

  render();

  // A link from the journal such as /journal/calendar#event-id highlights that event.
  const linked = location.hash
    ? document.getElementById(decodeURIComponent(location.hash.slice(1)))
    : null;
  if (linked?.matches('[data-event]')) {
    linked.classList.add('highlight');
    linked.scrollIntoView({ block: 'center' });
  }
})();
