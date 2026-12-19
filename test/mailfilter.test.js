import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isCoursework } from '../public/js/mailfilter.js';

test('spots coursework emails in English and Arabic', () => {
  assert.ok(isCoursework('CS101 Assignment 2', ''));
  assert.ok(isCoursework('Reminder', 'The quiz will be on Sunday'));
  assert.ok(isCoursework('معاد تسليم الشيت', ''));
  assert.ok(isCoursework('New post', '', 'noreply@e-learning.msa.edu.eg'));
  assert.ok(!isCoursework('Spring trip registration', 'Book your seat'));
});
