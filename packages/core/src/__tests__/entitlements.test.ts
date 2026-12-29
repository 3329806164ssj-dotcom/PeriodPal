import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FEATURE_CATALOG,
  hasFeatureAccess,
  IS_FREE_PRODUCT,
  listAvailableFeatures,
} from '../entitlements.js';

test('PeriodPal is configured as a 100% free product with zero paywalls', () => {
  assert.equal(IS_FREE_PRODUCT, true);
  assert.equal(hasFeatureAccess('core_tracking'), true);
  assert.equal(hasFeatureAccess('smart_prediction'), true);
  assert.equal(hasFeatureAccess('basic_analytics'), true);
  assert.equal(hasFeatureAccess('data_export'), true);
  assert.equal(hasFeatureAccess('cloud_sync_multi_device'), true);
  assert.equal(hasFeatureAccess('ai_deep_report'), false); // Not implemented yet (Phase 3, planned free)
  assert.ok(listAvailableFeatures().length === FEATURE_CATALOG.filter((f) => f.availableNow).length);
});
