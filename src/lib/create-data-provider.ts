/**
 * Factory for creating voice data providers.
 */

import { DemoDataProvider } from './demo-data-provider.js';
import { HttpDataProvider } from './http-data-provider.js';
import type { VoiceDataProvider, DataProviderConfig } from './data-provider.js';

/**
 * Create a voice data provider based on configuration.
 * Returns demo provider if no HTTP URL is configured.
 */
export function createDataProvider(config: DataProviderConfig): VoiceDataProvider {
  // Use HTTP adapter if URL is provided
  if (config.httpUrl) {
    if (!config.httpToken) {
      throw new Error('VOICE_DATA_TOKEN required when VOICE_DATA_URL is set');
    }
    console.log('[DataProvider] Using HTTP adapter');
    return new HttpDataProvider({
      baseUrl: config.httpUrl,
      token: config.httpToken,
    });
  }

  // Default to demo data
  console.log('[DataProvider] Using built-in demo data');
  return new DemoDataProvider();
}
