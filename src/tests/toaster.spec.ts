import { describe, it, vi } from 'vitest';
import PropsToastTest from './PropsToastTest.svelte';
import MultiToasterTest from './MultiToasterTest.svelte';
import { render, waitFor } from '@testing-library/svelte';
import { userEvent } from '@testing-library/user-event';
import { toast, toastState } from '#lib/toast-state.svelte.js';
import Toaster from '#lib/Toaster.svelte';
import { sleep } from './utils.js';
import type { ToasterProps } from '#lib/index.js';

function setup(props: { cb: (t: typeof toast) => void } & ToasterProps) {
	const user = userEvent.setup();
	const returned = render(PropsToastTest, { props });
	const trigger = returned.getByTestId('trigger');

	return {
		trigger,
		user,
		...returned
	};
}

describe('Toaster', () => {
	beforeEach(() => {
		toastState.reset();
	});

	describe('system theme listener', () => {
		afterEach(() => vi.unstubAllGlobals());

		it.each(['modern', 'legacy'])('removes the %s listener on unmount', (api) => {
			const add = vi.fn();
			const remove = vi.fn();
			const eventArgs = api === 'modern' ? ['change'] : [];
			vi.stubGlobal(
				'matchMedia',
				vi.fn(() => ({
					matches: false,
					...(api === 'modern'
						? { addEventListener: add, removeEventListener: remove }
						: { addListener: add, removeListener: remove })
				}))
			);
			const { unmount } = render(Toaster, { props: { theme: 'system' } });

			expect(add).toHaveBeenCalledExactlyOnceWith(...eventArgs, expect.any(Function));
			const handler = add.mock.calls[0]!.at(-1);
			unmount();

			expect(remove).toHaveBeenCalledExactlyOnceWith(...eventArgs, handler);
		});

		it('only listens while the theme is system', async () => {
			const addEventListener = vi.fn();
			const removeEventListener = vi.fn();
			vi.stubGlobal(
				'matchMedia',
				vi.fn(() => ({ matches: false, addEventListener, removeEventListener }))
			);
			const { rerender, unmount } = render(Toaster, { props: { theme: 'system' } });
			expect(addEventListener).toHaveBeenCalledTimes(1);
			const firstHandler = addEventListener.mock.calls[0]![1];

			await rerender({ theme: 'dark' });

			expect(removeEventListener).toHaveBeenCalledExactlyOnceWith('change', firstHandler);
			expect(addEventListener).toHaveBeenCalledTimes(1);

			await rerender({ theme: 'system' });

			expect(addEventListener).toHaveBeenCalledTimes(2);
			const secondHandler = addEventListener.mock.calls[1]![1];
			unmount();
			expect(removeEventListener).toHaveBeenNthCalledWith(2, 'change', secondHandler);
		});
	});

	it('applies classes.default only to toasts without a type', async () => {
		const { user, trigger, container } = setup({
			cb: (toast) => {
				toast('Plain toast');
				toast.success('Success toast');
			},
			toastOptions: {
				classes: {
					default: 'default-toast-class',
					success: 'success-toast-class'
				}
			}
		});

		await user.click(trigger);

		const plain = container.querySelector('[data-sonner-toast][data-type="default"]');
		const success = container.querySelector('[data-sonner-toast][data-type="success"]');

		expect(plain).toHaveClass('default-toast-class');
		expect(success).toHaveClass('success-toast-class');
		expect(success).not.toHaveClass('default-toast-class');
	});

	it('shows a toast created before the Toaster mounts', async () => {
		toast('Created before mount');

		const { getByText } = setup({ cb: () => {} });

		await waitFor(() => expect(getByText('Created before mount')).toBeVisible());
	});

	it('routes toasts to the toaster matching their toasterId', async () => {
		const user = userEvent.setup();
		const { getByTestId } = render(MultiToasterTest, {
			props: {
				cb: () => {
					toast('For the default toaster');
					toast('For the named toaster', { toasterId: 'secondary' });
				}
			}
		});

		await user.click(getByTestId('trigger'));

		const defaultToaster = getByTestId('default-toaster');
		const namedToaster = getByTestId('named-toaster');

		expect(defaultToaster).toHaveTextContent('For the default toaster');
		expect(defaultToaster).not.toHaveTextContent('For the named toaster');
		expect(namedToaster).toHaveTextContent('For the named toaster');
		expect(namedToaster).not.toHaveTextContent('For the default toaster');
	});

	it('dismisses toasts across all toasters with toast.dismiss()', async () => {
		const user = userEvent.setup();
		const { getByTestId } = render(MultiToasterTest, {
			props: {
				cb: () => {
					toast('Default toast');
					toast('Named toast', { toasterId: 'secondary' });
					setTimeout(() => toast.dismiss(), 100);
				}
			}
		});

		await user.click(getByTestId('trigger'));
		expect(getByTestId('default-toaster')).toHaveTextContent('Default toast');

		await sleep(500);
		expect(
			document.querySelectorAll('[data-sonner-toast]:not([data-removed="true"])').length
		).toBe(0);
	});

	it('registers heights newest-first when toasts mount in the same tick', async () => {
		let olderId: string | number;
		let newerId: string | number;
		const { user, trigger } = setup({
			cb: (toast) => {
				olderId = toast('Older toast');
				newerId = toast('Newer toast');
			}
		});

		await user.click(trigger);

		await waitFor(() => expect(toastState.heights.length).toBe(2));
		expect(toastState.heights.map((height) => height.toastId)).toEqual([newerId!, olderId!]);
	});

	it('uses the gap prop in the offset math', async () => {
		const { user, trigger, container } = setup({
			cb: (toast) => {
				toast('First toast');
				toast('Second toast');
			},
			gap: 20
		});

		await user.click(trigger);

		const offsets = Array.from(
			container.querySelectorAll<HTMLElement>('[data-sonner-toast]')
		).map((el) => el.style.getPropertyValue('--offset'));

		// jsdom measures zero heights, so the non-front toast's offset is exactly the gap
		expect(offsets).toContain('20px');
	});

	it('shows the close button when set via toastOptions', async () => {
		const { user, trigger, container } = setup({
			cb: (toast) => toast('With close button'),
			toastOptions: { closeButton: true }
		});

		await user.click(trigger);
		expect(container.querySelector('[data-close-button]')).not.toBeNull();
	});
});
