import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({ api: { post: vi.fn() } }));

import { api } from './api';
import { giftsApi } from './giftsApi';

beforeEach(() => {
  api.post.mockReset().mockResolvedValue({ data: { id: 'g' } });
});

describe('giftsApi.send', () => {
  it('sends the clientId', async () => {
    await expect(giftsApi.send({ giftId: 'a', receiverId: 'x', clientId: 'k' })).resolves.toEqual({ id: 'g' });
    expect(api.post).toHaveBeenCalledWith('/gifts', { giftId: 'a', receiverId: 'x', clientId: 'k' });
  });

  it('without a clientId there is no request', async () => {
    await expect(giftsApi.send({ giftId: 'a', receiverId: 'x' })).rejects.toThrow('clientId is required');
    expect(api.post).not.toHaveBeenCalled();
  });
});
