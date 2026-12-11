import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import Post from './Post';
import { postsApi } from '../../services/postsApi';

const { t } = vi.hoisted(() => ({ t: key => key }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t }) }));
vi.mock('../../services/postsApi', () => ({ postsApi: { getById: vi.fn() } }));
vi.mock('../PostFeed/PostFeedBody', () => ({ default: ({ post, onOpenLightbox }) => <button onClick={() => onOpenLightbox(['/first.jpg', '/second.jpg'], 1)}>{post.text}</button> }));
vi.mock('../PostFeed/ImageLightbox', () => ({ default: ({ isOpen, images, index, onClose }) => isOpen ? <div role="dialog">{images[index]}<button onClick={onClose}>Close</button></div> : null }));
afterEach(() => { cleanup(); vi.resetAllMocks(); });

it('loads an enveloped original post and opens its media viewer', async () => {
  postsApi.getById.mockResolvedValue({ data: { post: { id: 'original', fullText: 'Original publication', author: { username: 'author' }, media: [] } } });
  render(<MemoryRouter initialEntries={['/post/original']}><Routes><Route path="/post/:postId" element={<Post />} /></Routes></MemoryRouter>);
  fireEvent.click(await screen.findByRole('button', { name: 'Original publication' }));
  expect(screen.getByRole('dialog').textContent).toContain('/second.jpg');
  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  expect(screen.queryByRole('dialog')).toBeNull();
});
