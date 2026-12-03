import { company, units } from '../../data/site.mjs';
import { icon, page, photo } from './site.mjs';

const field = ({ id, label, type = 'text', name, autocomplete, hint = '', attrs = '' }) =>
  `<label class="field" for="${id}"><span>${label}</span><input id="${id}" name="${name}" type="${type}" autocomplete="${autocomplete}" ${attrs} required>${hint ? `<small>${hint}</small>` : ''}</label>`;

const loftSelect = (id) =>
  `<label class="field" for="${id}"><span>Which loft are you in? <em>Optional</em></span><select id="${id}" name="unit"><option value="">Prefer not to say</option>${units.map((unit) => `<option value="${unit.id}">${unit.name}</option>`).join('')}</select><small>Shown beside your name, so neighbours know who is where.</small></label>`;

const formShell = ({ eyebrow, heading, intro, form, aside = '' }) =>
  `<section class="section-wrap auth-layout"><div class="auth-card glass-panel"><p class="eyebrow">${eyebrow}</p><h1>${heading}</h1><p class="auth-intro">${intro}</p>${form}</div>${aside}</section>`;

const urgentNote = `<p class="lounge-urgent">${icon('phone')}<span>Something urgent in your loft? Call your hosts on <a href="tel:${company.phone}">${company.phoneLabel}</a>. In an emergency, call 911.</span></p>`;

const guidelines = `<ul class="lounge-guidelines"><li>${icon('check')}Be kind, and keep it about the stay and the neighbourhood.</li><li>${icon('check')}Never post door codes, Wi-Fi passwords or anything private.</li><li>${icon('check')}Hosts can remove messages and are not watching around the clock.</li></ul>`;

/** Where backup codes are shown, once, after signing up or renewing them. */
export const backupCodesPanel = `<div class="backup-codes" data-backup-codes hidden><p class="eyebrow">SAVE THESE NOW</p><h2>Your backup codes.</h2><p>We do not send emails, so these codes are the only way back into your account if you forget your password. Each one works once. Keep them somewhere safe: a password manager, a note, or a printout.</p><ol class="backup-code-list" data-backup-code-list></ol><div class="backup-actions"><button class="button secondary" type="button" data-copy-codes>${icon('copy')}Copy</button><button class="button secondary" type="button" data-download-codes>${icon('download')}Download</button><button class="button secondary" type="button" data-print-codes>${icon('print')}Print</button></div><label class="check"><input type="checkbox" data-codes-saved><span>I have saved my backup codes somewhere safe.</span></label><a class="button primary" href="/lounge" data-codes-continue aria-disabled="true">Continue to the lounge ${icon('arrow')}</a></div>`;

export function loungePage() {
  const kinds = [
    ['chat', 'Chat'],
    ['heads-up', 'Heads-up'],
    ['question', 'Question'],
    ['tip', 'Local tip'],
  ];
  return page({
    title: 'The guest lounge',
    description:
      'A private group chat for guests of the Old Town Lofts: share a heads-up, ask a neighbour, pass on a good find.',
    path: '/lounge',
    active: 'lounge',
    scripts: ['lounge.js'],
    body: `<div data-lounge-welcome><section class="section-wrap page-intro"><p class="eyebrow">THE GUEST LOUNGE · FOR GUESTS OF THE LOFTS</p><h1>Say hello to<br> <span>the neighbours.</span></h1><p>A private group chat for everyone staying at the Old Town Lofts.<br> Share a heads-up, ask a quick question, pass on a good find.</p><div class="hero-actions"><a class="button primary" href="/lounge/join">Join with your sign-up code ${icon('arrow')}</a><a class="button secondary" href="/lounge/sign-in">Sign in</a></div></section><section class="section-wrap lounge-features"><article class="glass-panel">${icon('megaphone')}<h2>Share a heads-up.</h2><p>A delivery left at the wrong door, a street closed for an event, a noisy afternoon of building work. Let the neighbours know.</p></article><article class="glass-panel">${icon('chat')}<h2>Ask the neighbours.</h2><p>Anyone found a good coffee nearby? Sharing a ride to the airport? Someone probably knows.</p></article><article class="glass-panel">${icon('key')}<h2>Guests only.</h2><p>Accounts need a sign-up code from your hosts, sent with your reservation. Everything else on this site works without one.</p></article></section></div>
<section class="section-wrap lounge-room" data-lounge-room hidden><header class="lounge-header"><div><p class="eyebrow">THE GUEST LOUNGE</p><h1>Old Town Lofts</h1></div><div class="lounge-status"><span class="lounge-online" data-lounge-online>${icon('dot')}Connecting…</span><a class="button secondary" href="/account">${icon('user')}<span data-lounge-name>Your account</span></a></div></header>${urgentNote}<div class="lounge-chat glass-panel"><div class="lounge-log" data-lounge-log tabindex="0" role="log" aria-label="Lounge messages" aria-live="polite"><button class="text-link lounge-earlier" type="button" data-lounge-earlier hidden>Show earlier messages</button><div class="lounge-empty" data-lounge-empty hidden>${icon('chat')}<h2>It’s quiet in here.</h2><p>Be the first to say hello, or share something useful for the building.</p></div><ol class="lounge-messages" data-lounge-messages></ol></div><button class="lounge-jump" type="button" data-lounge-jump hidden>New messages ${icon('arrow', 'down')}</button><form class="lounge-form" data-lounge-form><div class="lounge-kinds" role="radiogroup" aria-label="Kind of message">${kinds.map(([value, label], index) => `<label><input type="radio" name="kind" value="${value}" ${index === 0 ? 'checked' : ''}><span>${label}</span></label>`).join('')}</div><div class="lounge-compose"><label class="sr-only" for="lounge-input">Your message</label><textarea id="lounge-input" name="body" rows="1" maxlength="1500" placeholder="Write to the lounge…" required></textarea><button class="button primary" type="submit">Send ${icon('send')}</button></div><p class="form-feedback" role="status" data-lounge-feedback></p></form></div><details class="lounge-about"><summary>Lounge guidelines<span>+</span></summary>${guidelines}</details></section>`,
  });
}

export function joinPage() {
  return page({
    title: 'Join the guest lounge',
    description:
      'Create a guest account for the Old Town Lofts lounge with the sign-up code from your hosts.',
    path: '/lounge/join',
    active: 'lounge',
    robots: 'noindex',
    scripts: ['account.js'],
    body: formShell({
      eyebrow: 'JOIN THE GUEST LOUNGE',
      heading: 'Create your<br> <span>guest account.</span>',
      intro:
        'It takes a minute. You will need the sign-up code your hosts sent with your reservation.',
      form: `<form class="auth-form" data-auth="signup" novalidate>${field({ id: 'join-code', label: 'Sign-up code', name: 'signupCode', autocomplete: 'off', hint: 'From your hosts. Not your door code.', attrs: 'autocapitalize="characters" spellcheck="false" maxlength="60"' })}${field({ id: 'join-name', label: 'Your name', name: 'name', autocomplete: 'name', hint: 'This is what other guests see beside your messages.', attrs: 'maxlength="40"' })}${field({ id: 'join-email', label: 'Email address', name: 'email', type: 'email', autocomplete: 'email', hint: 'Used to sign in. We will not send a confirmation email.', attrs: 'maxlength="254"' })}${loftSelect('join-unit')}${field({ id: 'join-password', label: 'Password', name: 'password', type: 'password', autocomplete: 'new-password', hint: 'At least 8 characters.', attrs: 'minlength="8" maxlength="200"' })}<label class="check"><input type="checkbox" name="marketingOptIn"><span>Yes, Zephyr Rentals may email me occasional news and offers. <em>Optional. You can change this any time in your account.</em></span></label><p class="form-feedback" role="alert" data-auth-feedback></p><button class="button primary" type="submit">Create my account ${icon('arrow')}</button><p class="auth-fineprint">By joining you agree to keep the lounge friendly and to our <a href="/privacy">privacy notes</a>.</p></form>${backupCodesPanel}<p class="auth-switch" data-auth-switch>Already have an account? <a href="/lounge/sign-in">Sign in</a></p>`,
      aside: `<aside class="auth-aside"><h2>Good to know.</h2>${guidelines}<p class="small-note">The lounge is the only part of this site that needs an account. Booking, the guides, the journal and the concierge are open to everyone.</p></aside>`,
    }),
  });
}

export function signInPage() {
  return page({
    title: 'Sign in to the guest lounge',
    description: 'Sign in to your Old Town Lofts guest account.',
    path: '/lounge/sign-in',
    active: 'lounge',
    robots: 'noindex',
    scripts: ['account.js'],
    body: formShell({
      eyebrow: 'THE GUEST LOUNGE',
      heading: 'Welcome<br> <span>back.</span>',
      intro: 'Sign in to pick up the conversation.',
      form: `<form class="auth-form" data-auth="login" novalidate>${field({ id: 'login-email', label: 'Email address', name: 'email', type: 'email', autocomplete: 'email' })}${field({ id: 'login-password', label: 'Password', name: 'password', type: 'password', autocomplete: 'current-password' })}<p class="form-feedback" role="alert" data-auth-feedback></p><button class="button primary" type="submit">Sign in ${icon('arrow')}</button></form><p class="auth-switch"><a href="/lounge/recover">Forgot your password?</a> · New here? <a href="/lounge/join">Join with your code</a></p>`,
    }),
  });
}

export function recoverPage() {
  return page({
    title: 'Reset your password',
    description: 'Use one of your backup codes to set a new password for your guest account.',
    path: '/lounge/recover',
    active: 'lounge',
    robots: 'noindex',
    scripts: ['account.js'],
    body: formShell({
      eyebrow: 'A WAY BACK IN',
      heading: 'Reset your<br> <span>password.</span>',
      intro:
        'Enter your email, one of the backup codes you saved when you joined, and a new password. Each backup code works once.',
      form: `<form class="auth-form" data-auth="recover" novalidate>${field({ id: 'recover-email', label: 'Email address', name: 'email', type: 'email', autocomplete: 'email' })}${field({ id: 'recover-code', label: 'Backup code', name: 'backupCode', autocomplete: 'off', hint: 'Looks like ABCD-EFGH-JKMN-PQRS.', attrs: 'autocapitalize="characters" spellcheck="false" maxlength="40"' })}${field({ id: 'recover-password', label: 'New password', name: 'newPassword', type: 'password', autocomplete: 'new-password', hint: 'At least 8 characters.', attrs: 'minlength="8" maxlength="200"' })}<p class="form-feedback" role="alert" data-auth-feedback></p><button class="button primary" type="submit">Set new password ${icon('arrow')}</button></form><p class="auth-switch">No backup codes left? <a href="/contact">Contact your hosts</a> and we will help. · <a href="/lounge/sign-in">Back to sign in</a></p>`,
    }),
  });
}

export function accountPage() {
  return page({
    title: 'Your guest account',
    description: 'Manage your Old Town Lofts guest account.',
    path: '/account',
    active: 'lounge',
    robots: 'noindex',
    scripts: ['account.js'],
    body: `<section class="section-wrap account" data-account hidden><header class="account-header"><div><p class="eyebrow">YOUR GUEST ACCOUNT</p><h1 data-account-greeting>Hello.</h1><p data-account-email></p></div><div class="hero-actions"><a class="button primary" href="/lounge">${icon('chat')}Open the lounge</a><button class="button secondary" type="button" data-sign-out>Sign out</button></div></header><div class="account-grid"><form class="account-card glass-panel" data-account-form="profile" novalidate><h2>Your details.</h2>${field({ id: 'account-name', label: 'Name shown in the lounge', name: 'name', autocomplete: 'name', attrs: 'maxlength="40"' })}${loftSelect('account-unit')}<label class="check"><input type="checkbox" name="marketingOptIn"><span>Email me occasional news and offers from Zephyr Rentals.</span></label><p class="form-feedback" role="status" data-auth-feedback></p><button class="button primary" type="submit">Save changes</button></form><form class="account-card glass-panel" data-account-form="password" novalidate><h2>Change password.</h2>${field({ id: 'account-current', label: 'Current password', name: 'currentPassword', type: 'password', autocomplete: 'current-password' })}${field({ id: 'account-new', label: 'New password', name: 'newPassword', type: 'password', autocomplete: 'new-password', hint: 'At least 8 characters. Other devices will be signed out.', attrs: 'minlength="8" maxlength="200"' })}<p class="form-feedback" role="status" data-auth-feedback></p><button class="button secondary" type="submit">Update password</button></form><div class="account-card glass-panel"><h2>Backup codes.</h2><p>You have <strong data-codes-remaining>…</strong> unused backup codes. They are the way back in if you forget your password, since we do not send reset emails.</p><form data-account-form="codes" novalidate>${field({ id: 'codes-password', label: 'Password, to make a new set', name: 'currentPassword', type: 'password', autocomplete: 'current-password', hint: 'Making a new set cancels the old codes.' })}<p class="form-feedback" role="status" data-auth-feedback></p><button class="button secondary" type="submit">Make new backup codes</button></form>${backupCodesPanel.replace('<a class="button primary" href="/lounge" data-codes-continue aria-disabled="true">Continue to the lounge', '<a class="button primary" href="/account" data-codes-continue aria-disabled="true">Done')}</div><form class="account-card account-danger" data-account-form="delete" novalidate><h2>Delete account.</h2><p>This removes your account, your email address and every message you have posted in the lounge. It cannot be undone.</p>${field({ id: 'delete-password', label: 'Password, to confirm', name: 'currentPassword', type: 'password', autocomplete: 'current-password' })}<p class="form-feedback" role="status" data-auth-feedback></p><button class="button danger" type="submit">Delete my account</button></form></div></section><section class="section-wrap page-intro" data-account-signed-out hidden><p class="eyebrow">YOUR GUEST ACCOUNT</p><h1>Sign in<br> <span>to continue.</span></h1><div class="hero-actions"><a class="button primary" href="/lounge/sign-in">Sign in ${icon('arrow')}</a><a class="button secondary" href="/lounge/join">Join with your code</a></div></section>`,
  });
}

/** The page a guest lands on when they scan the card in their loft. */
export function welcomePage(unit) {
  const tile = (href, iconName, title, text, attrs = '') =>
    `<a class="welcome-tile glass-panel" href="${href}" ${attrs}><span class="tile-icon">${icon(iconName)}</span><span><strong>${title}</strong><small>${text}</small></span>${icon('arrow')}</a>`;
  return page({
    title: `Welcome to ${unit.name}`,
    description: `Everything for your stay in ${unit.name} at the Old Town Lofts: the stay guide, your concierge, today in Scottsdale and the guest lounge.`,
    path: '/welcome/' + unit.id,
    active: 'stay',
    robots: 'noindex',
    body: `<section class="section-wrap welcome-hero"><div class="welcome-photo">${photo(unit.cover, { lazy: false })}</div><div class="welcome-copy"><p class="eyebrow">WELCOME TO ${unit.name.toUpperCase()} · OLD TOWN LOFTS</p><h1>Make yourself<br> <span>at home.</span></h1><p>Everything for your stay, in one place. Save this page to your home screen and it is always a tap away.</p><div class="hero-actions"><button class="button primary" type="button" data-concierge-open>${icon('sparkle')}Ask the concierge</button><a class="button secondary" href="/guide/your-stay">Open the stay guide</a></div></div></section>
<section class="section-wrap today-strip" data-today hidden><div class="glass-panel today-panel"><div class="today-copy"><p class="eyebrow">THE ZEPHYR DAILY · <span data-today-date></span></p><h2 data-today-headline></h2><p data-today-dek></p><a class="button secondary" href="/journal">Read today’s edition ${icon('arrow')}</a></div><ul class="today-list" data-today-list></ul></div></section>
<section class="section-wrap welcome-grid">${tile('/guide/your-stay', 'pin', 'Your stay guide', 'Parking, the TV, the thermostat and check-out')}<button class="welcome-tile glass-panel" type="button" data-concierge-open data-concierge-ask="What should we know for our first evening here?"><span class="tile-icon">${icon('sparkle')}</span><span><strong>Your concierge</strong><small>Ask anything, any hour. Answers in seconds</small></span>${icon('arrow')}</button>${tile('/journal', 'news', 'Today in Scottsdale', 'Local news and the day’s picks, fresh each morning')}${tile('/journal/calendar', 'calendar', 'What’s on', 'Music, markets, art and events while you are here')}${tile('/guide/restaurants', 'kitchen', 'Eat & drink', 'Your hosts’ favourite tables, brunches and bars')}${tile('/guide/explore', 'sun', 'Explore', 'The Greenbelt, galleries and good days out')}${tile('/lounge/join?unit=' + unit.id, 'chat', 'The guest lounge', 'Group chat with your neighbours. Use the code on your welcome card')}${tile('tel:' + company.phone, 'phone', 'Call your hosts', company.phoneLabel + ' · for anything in the loft')}</section>
<section class="section-wrap practical-note"><h2>Before you go.</h2><p>Check-out is by ${company.checkOut}. Sign out of any streaming accounts on the TV, and message your hosts if you need anything at all.</p></section>`,
  });
}
