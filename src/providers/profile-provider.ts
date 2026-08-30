import type { Profile } from '../types.js';

export interface ProfileProvider {
  getProfile(profileUrl: string): Promise<Profile>;
}
