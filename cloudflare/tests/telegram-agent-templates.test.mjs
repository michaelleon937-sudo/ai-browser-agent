import test from 'node:test';
import assert from 'node:assert/strict';
import { renderTelegramTemplate, TELEGRAM_TEMPLATE_NAMES, getTelegramTemplateMetadata, assertTelegramTemplateSendable } from '../telegram-agent/templates.js';

test('the complete 24-template bilingual library renders in both languages', () => {
  assert.equal(TELEGRAM_TEMPLATE_NAMES.length, 24);
  for (const name of TELEGRAM_TEMPLATE_NAMES) for (const language of ['sw', 'en']) {
    const result = renderTelegramTemplate(name, language, {
      customerName: 'Test Customer', serviceName: 'Business Website Factory', reason: 'business fit',
      nextInput: 'business goals', price: 'TZS 500,000', priceNote: 'Scope is subject to review.',
      orderId: 'TEST-001', nextStep: 'team review', amount: 'TZS 100,000', status: 'in review',
      progress: 'requirements collected', deliveryLink: 'https://example.test/preview',
      revisionDetails: 'Update the hero text', subject: 'service delivery',
      appointmentDate: '2027-01-05', appointmentTime: '10:00', paymentDue: '2027-01-10',
      surveyLink: 'https://example.test/survey', summary: 'Initial scope',
    });
    assert.equal(result.language, language);
    assert.equal(result.parseMode, 'HTML');
    assert.match(result.html, /NEXORA INTELLIGENCE/);
    assert.ok(result.plainText.length > 0);
  }
});
test('template variables are HTML-escaped and welcome buttons use supported callbacks', () => {
  const result = renderTelegramTemplate('first_time_onboarding', 'sw', { customerName: '<script>alert(1)</script>' });
  assert.match(result.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(result.html, /<script>/);
  const callbacks = result.replyMarkup.inline_keyboard.flat().map((button) => button.callback_data);
  for (const callback of ['nexora:services','nexora:consultation','nexora:quote','nexora:support']) assert.ok(callbacks.includes(callback));
});
test('transactional templates are blocked without owner approval and verified events', () => {
  const payment = renderTelegramTemplate('deposit_confirmation', 'en');
  assert.equal(getTelegramTemplateMetadata('deposit_confirmation').requiresVerifiedEvent, true);
  assert.throws(() => assertTelegramTemplateSendable(payment, {}), /owner_approval/);
  assert.throws(() => assertTelegramTemplateSendable(payment, { ownerApproved: true }), /verified_event/);
  assert.equal(assertTelegramTemplateSendable(payment, { ownerApproved: true, verifiedEvent: true }), true);
});
