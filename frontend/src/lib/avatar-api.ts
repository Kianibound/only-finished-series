import { apiFetch } from './api-client';
import type { UserProfile } from './api-client';

export function chooseAvatar(payload: {
  source: 'starter' | 'provider';
  starter?: string;
}): Promise<UserProfile> {
  return apiFetch<UserProfile>('/users/me/avatar', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function uploadAvatar(file: File): Promise<UserProfile> {
  const formData = new FormData();
  formData.append('file', file);

  return apiFetch<UserProfile>('/users/me/avatar/upload', {
    method: 'POST',
    body: formData,
  });
}
