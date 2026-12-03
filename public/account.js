'use strict';
// Sign-up, sign-in, password recovery and the account page.
(() => {
  const { api, me, el, toast, $, $$ } = window.Zephyr;

  /** Where to go after signing in: only ever a path on this site. */
  function nextPath(fallback = '/lounge') {
    const next = new URLSearchParams(location.search).get('next') || '';
    return /^\/(?!\/)[\w\-./?=&%#]*$/.test(next) ? next : fallback;
  }

  function showProblem(form, error) {
    const feedback = form.querySelector('[data-auth-feedback]');
    feedback.textContent = error.message;
    feedback.classList.add('problem');
    for (const input of form.querySelectorAll('[aria-invalid]'))
      input.removeAttribute('aria-invalid');
    const field = error.field && form.elements[error.field];
    if (field) {
      field.setAttribute('aria-invalid', 'true');
      field.focus();
    }
  }

  function showSuccess(form, text) {
    const feedback = form.querySelector('[data-auth-feedback]');
    feedback.textContent = text;
    feedback.classList.remove('problem');
  }

  /** Collects a form's fields as the JSON body the API expects. */
  function values(form) {
    const body = {};
    for (const input of form.elements) {
      if (!input.name) continue;
      if (input.type === 'checkbox') body[input.name] = input.checked;
      else if (input.name === 'unit') body.unit = input.value ? Number(input.value) : null;
      else body[input.name] = input.value;
    }
    return body;
  }

  /** Runs a form submission with the button disabled and errors shown in place. */
  async function submit(form, work) {
    const button = form.querySelector('[type="submit"]');
    if (!form.checkValidity()) {
      const invalid = form.querySelector(':invalid');
      showProblem(form, { message: invalid.validationMessage, field: invalid.name });
      return;
    }
    button.disabled = true;
    try {
      await work(values(form));
    } catch (error) {
      showProblem(form, error);
    } finally {
      button.disabled = false;
    }
  }

  // ---- Backup codes ----

  function presentBackupCodes(panel, codes) {
    const list = panel.querySelector('[data-backup-code-list]');
    list.replaceChildren(...codes.map((code) => el('li', code)));
    const text =
      'Zephyr Rentals guest account: backup codes\n' +
      'Each code resets your password once at https://zephyr.rentals/lounge/recover\n\n' +
      codes.join('\n') +
      '\n';
    panel.querySelector('[data-copy-codes]').onclick = async () => {
      try {
        await navigator.clipboard.writeText(codes.join('\n'));
        toast('Backup codes copied.');
      } catch {
        toast('Copying was blocked. Select the codes and copy them by hand.');
      }
    };
    panel.querySelector('[data-download-codes]').onclick = () => {
      const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      const link = el('a');
      link.href = url;
      link.download = 'zephyr-backup-codes.txt';
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    panel.querySelector('[data-print-codes]').onclick = () => {
      document.body.classList.add('printing-codes');
      window.addEventListener(
        'afterprint',
        () => document.body.classList.remove('printing-codes'),
        {
          once: true,
        },
      );
      window.print();
    };
    const confirmed = panel.querySelector('[data-codes-saved]');
    const proceed = panel.querySelector('[data-codes-continue]');
    confirmed.checked = false;
    proceed.setAttribute('aria-disabled', 'true');
    confirmed.onchange = () => proceed.setAttribute('aria-disabled', String(!confirmed.checked));
    proceed.onclick = (event) => {
      if (!confirmed.checked) {
        event.preventDefault();
        toast('Tick the box once your codes are saved.');
      }
    };
    panel.hidden = false;
    panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
    panel.querySelector('h2').setAttribute('tabindex', '-1');
    panel.querySelector('h2').focus({ preventScroll: true });
  }

  // ---- Sign-up, sign-in and recovery forms ----

  const handlers = {
    async signup(form, body) {
      const result = await api('/api/auth/signup', { method: 'POST', body });
      form.hidden = true;
      $('[data-auth-switch]')?.remove();
      presentBackupCodes($('[data-backup-codes]'), result.backupCodes);
    },
    async login(form, body) {
      await api('/api/auth/login', { method: 'POST', body });
      location.assign(nextPath());
    },
    async recover(form, body) {
      const result = await api('/api/auth/recover', { method: 'POST', body });
      location.assign('/account?recovered=' + result.backupCodesRemaining);
    },
  };

  // The welcome page for each loft links here with ?unit=N, so the loft is already chosen.
  const chosenUnit = new URLSearchParams(location.search).get('unit');
  const unitField = $('[data-auth="signup"]')?.elements.unit;
  if (unitField && ['1', '2', '3'].includes(chosenUnit)) unitField.value = chosenUnit;

  for (const form of $$('[data-auth]')) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submit(form, (body) => handlers[form.dataset.auth](form, body));
    });
  }

  // ---- Account page ----

  const account = $('[data-account]');
  if (!account) return;

  async function loadAccount() {
    const signedIn = await me;
    if (!signedIn) {
      $('[data-account-signed-out]').hidden = false;
      return;
    }
    const { user, backupCodesRemaining } = await api('/api/account');
    $('[data-account-greeting]').textContent = 'Hello, ' + user.name.split(' ')[0] + '.';
    $('[data-account-email]').textContent =
      user.email + (user.role === 'host' ? ' · Host account' : '');
    const profile = $('[data-account-form="profile"]');
    profile.elements.name.value = user.name;
    profile.elements.unit.value = user.unit || '';
    profile.elements.marketingOptIn.checked = user.marketingOptIn;
    $('[data-codes-remaining]').textContent = backupCodesRemaining;
    account.hidden = false;

    const recovered = new URLSearchParams(location.search).get('recovered');
    if (recovered !== null) {
      toast(`Password updated. You have ${Number(recovered)} backup codes left.`);
      history.replaceState(null, '', '/account');
    }
  }
  loadAccount().catch(() => {
    $('[data-account-signed-out]').hidden = false;
  });

  const accountHandlers = {
    async profile(form, body) {
      await api('/api/account', { method: 'PATCH', body });
      showSuccess(form, 'Saved.');
    },
    async password(form, body) {
      await api('/api/account/password', { method: 'POST', body });
      form.reset();
      showSuccess(form, 'Password updated. Other devices have been signed out.');
    },
    async codes(form, body) {
      const result = await api('/api/account/backup-codes', { method: 'POST', body });
      form.reset();
      showSuccess(form, '');
      $('[data-codes-remaining]').textContent = result.backupCodes.length;
      presentBackupCodes($('[data-backup-codes]'), result.backupCodes);
    },
    async delete(form, body) {
      if (
        !confirm(
          'Delete your guest account and all of your lounge messages? This cannot be undone.',
        )
      )
        return;
      await api('/api/account', { method: 'DELETE', body });
      location.assign('/lounge');
    },
  };

  for (const form of $$('[data-account-form]')) {
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submit(form, (body) => accountHandlers[form.dataset.accountForm](form, body));
    });
  }

  $('[data-sign-out]').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST', body: {} }).catch(() => {});
    location.assign('/lounge');
  });
})();
