import { domToJpeg } from 'modern-screenshot';

export async function cardToJpegBlob(
	node: HTMLElement,
	width: number,
	height: number
): Promise<Blob> {
	await document.fonts.ready;
	const dataUrl = await domToJpeg(node, {
		width,
		height,
		scale: 1,
		quality: 0.92,
		backgroundColor: '#0d0f14'
	});
	return (await fetch(dataUrl)).blob();
}

export function downloadBlob(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	a.remove();
	setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function canShareFiles(): boolean {
	try {
		return (
			typeof navigator.canShare === 'function' &&
			navigator.canShare({ files: [new File([''], 'x.jpg', { type: 'image/jpeg' })] })
		);
	} catch {
		return false;
	}
}

export async function shareBlob(blob: Blob, filename: string, text: string): Promise<void> {
	const file = new File([blob], filename, { type: 'image/jpeg' });
	try {
		await navigator.share({ files: [file], text });
	} catch (e) {
		if ((e as DOMException)?.name !== 'AbortError') {
			throw e;
		}
	}
}
