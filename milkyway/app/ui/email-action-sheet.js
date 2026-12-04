import { t } from '../core/i18n.js';
import { authErrorMessage } from '../core/auth-errors.js';
import { supabase } from '../core/net.js';
import { Sheet } from './sheet.js';
import { h, toast } from './dom.js';

let nextSheetId = 0;

function inboxUrl(address, subject) {
  const domain = String(address || '').trim().toLowerCase().split('@').pop() || '';
  if (['gmail.com', 'googlemail.com'].includes(domain)) return 'https://mail.google.com/mail/u/0/';
  if (/^(?:outlook|hotmail|live|msn)\./.test(domain)) return 'https://outlook.live.com/mail/0/';
  if (domain.startsWith('yahoo.')) return 'https://mail.yahoo.com/';
  if (domain === 'icloud.com' || domain === 'me.com') return 'https://www.icloud.com/mail/';
  const recipient = encodeURIComponent(String(address || '').trim()).replace(/%40/gi, '@');
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}`;
}

export class EmailActionSheet {
  constructor() {
    this.sheet = new Sheet({ title: t('confirmEmailTitle'), className: 'auth-confirmation-sheet' });
    this.sheet.root.id = `mw-email-action-sheet-${++nextSheetId}`;
    this.copy = h('p', { class: 'auth-confirmation-copy' });
    this.address = h('p', { class: 'auth-confirmation-email' });
    this.fallback = h('p', { class: 'auth-confirmation-fallback' });
    this.otp = h('input', {
      class: 'field', type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code',
      maxlength: '12', required: true, placeholder: t('emailOtpPlaceholder'),
    });
    this.otpStatus = h('p', { class: 'auth-confirmation-otp-status', role: 'status', 'aria-live': 'polite' });
    this.otpButton = h('button', { class: 'pill-btn hot wide', type: 'submit' }, t('emailOtpVerify'));
    this.otpForm = h('form', {
      class: 'auth-confirmation-otp-form', hidden: true,
      onsubmit: async event => {
        event.preventDefault();
        const token = this.otp.value.trim();
        if (!token || !this.address.textContent) return;
        this.otpButton.disabled = true;
        this.otpStatus.textContent = t('loading');
        try {
          const sb = await supabase();
          const { error } = await sb.auth.verifyOtp({
            email: this.address.textContent,
            token,
            type: this.otpType,
          });
          if (error) throw error;
          this.sheet.close();
          toast(t('emailOtpVerified'));
        } catch (error) {
          this.otpStatus.textContent = authErrorMessage(error);
        } finally {
          this.otpButton.disabled = false;
        }
      },
    }, this.otp, this.otpButton, this.otpStatus);
    this.openButton = h('a', {
      class: 'pill-btn hot wide auth-confirmation-open-email',
      href: 'mailto:',
    }, t('openEmailApp'));
    this.closeButton = h('button', {
      class: 'pill-btn auth-confirmation-later',
      type: 'button',
      onclick: () => this.sheet.close(),
    }, t('notNow'));
    this.sheet.body.append(
      this.copy,
      h('div', { class: 'auth-confirmation-address' },
        h('span', { class: 'auth-confirmation-address-label' }, t('email')),
        this.address),
      this.otpForm,
      h('div', { class: 'auth-confirmation-actions' }, this.openButton, this.closeButton),
      this.fallback,
    );
  }

  open({ email, kind = 'confirm' } = {}) {
    const reset = kind === 'reset';
    const change = kind === 'change';
    const magic = kind === 'magic';
    this.otpType = magic ? 'email' : 'signup';
    this.otpForm.hidden = !(magic || (!reset && !change));
    this.otp.value = '';
    this.otpStatus.textContent = '';
    const titleKey = reset ? 'resetEmailTitle' : change ? 'emailChangeTitle'
      : magic ? 'magicLinkTitle' : 'confirmEmailTitle';
    this.sheet.title = t(titleKey);
    this.copy.textContent = t(reset ? 'resetEmailInstructions'
      : change ? 'emailChangeInstructions' : magic ? 'magicLinkInstructions' : 'confirmEmailInstructions');
    this.address.textContent = String(email || '').trim();
    this.fallback.textContent = t(change ? 'emailChangeFallback'
      : magic ? 'magicLinkFallback' : 'confirmEmailFallback');
    this.openButton.href = inboxUrl(this.address.textContent, t(titleKey));
    if (/^https:\/\//i.test(this.openButton.href)) {
      this.openButton.target = '_blank';
      this.openButton.rel = 'noopener noreferrer';
    } else {
      this.openButton.removeAttribute('target');
      this.openButton.removeAttribute('rel');
    }
    this.sheet.open();
  }
}
