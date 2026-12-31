import { IMAGES } from '@lobby/shared';
import { ChevronLeft, ChevronRight, ImagePlus, LoaderCircle, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiFailure, type Picture } from './api';
import { useT } from './i18n';
import { useAct } from './ui';

export const mediaUrl = (id: string) => `/media/${id}`;

/** Reduz no aparelho: menos dados no celular, e a reconversão já descarta localização e modelo da câmera. */
export async function shrink(file: File, side: number): Promise<Blob> {
  const source = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new ApiFailure(422, 'image_invalid');
  });
  const scale = Math.min(1, side / Math.max(source.width, source.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height);
  source.close();
  const encode = (type: string, quality: number) =>
    new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
  for (const quality of [0.82, 0.6, 0.4]) {
    let blob = await encode('image/webp', quality);
    // Navegador sem WebP devolve PNG no lugar.
    if (blob?.type !== 'image/webp') blob = await encode('image/jpeg', quality);
    if (blob && blob.size <= IMAGES.maxBytes) return blob;
  }
  throw new ApiFailure(413, 'image_large');
}

export function useImages(max: number = IMAGES.perPost, side = 1920) {
  const act = useAct();
  const [list, setList] = useState<Picture[]>([]);
  const [busy, setBusy] = useState(0);
  const [dropped, setDropped] = useState(false);
  const add = async (files: Iterable<File>) => {
    const picked = [...files].filter((f) => f.type.startsWith('image/')).slice(0, max - list.length - busy);
    if (!picked.length) return;
    setBusy((n) => n + picked.length);
    for (const f of picked) {
      await act(async () => {
        const { image } = await api<{ image: Picture }>('/api/images', 'POST', await shrink(f, side));
        setList((l) => [...l, image].slice(0, max));
      });
      setBusy((n) => n - 1);
    }
  };
  const remove = (id: string) => {
    setList((l) => l.filter((i) => i.id !== id));
    void api(`/api/images/${id}`, 'DELETE').catch(() => {});
  };
  /** Para capas: o campo só vai ao servidor se mudou. */
  const change = (current: string | null) => {
    const next = list[0]?.id ?? (dropped ? null : current);
    return next === current ? {} : { cover: next };
  };
  return {
    list,
    setList,
    ids: list.map((i) => i.id),
    busy,
    add,
    remove,
    full: list.length + busy >= max,
    dropped,
    setDropped,
    change,
  };
}
export type Images = ReturnType<typeof useImages>;

export function PickButton({
  images,
  className = 'btn-soft justify-self-start',
  children,
}: {
  images: Images;
  className?: string;
  children?: ReactNode;
}) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept="image/*"
        multiple
        hidden
        data-testid="pick"
        onChange={(e) => {
          void images.add([...(e.target.files ?? [])]);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        className={className}
        disabled={images.full}
        {...(children ? {} : { 'aria-label': t('addImage'), title: t('addImage') })}
        onClick={() => ref.current?.click()}
      >
        {images.busy ? <LoaderCircle size={19} className="animate-spin" /> : <ImagePlus size={19} />}
        {children}
      </button>
    </>
  );
}
export function Picked({ images }: { images: Images }) {
  const t = useT();
  if (!images.list.length && !images.busy) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-live="polite">
      {images.list.map((i) => (
        <li key={i.id} className="relative">
          <img
            src={mediaUrl(i.id)}
            alt={t('imagePreview')}
            className="size-20 rounded-lg border border-line object-cover"
          />
          <button
            type="button"
            className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full border border-line bg-panel hover:text-danger"
            aria-label={t('removeImage')}
            onClick={() => images.remove(i.id)}
          >
            <X size={15} />
          </button>
        </li>
      ))}
      {Array.from({ length: images.busy }, (_, n) => (
        <li key={n} className="grid size-20 place-items-center rounded-lg border border-dashed border-line">
          <LoaderCircle size={20} className="animate-spin text-dim" aria-label={t('sending')} />
        </li>
      ))}
    </ul>
  );
}

/** Trocar ou tirar a capa que já existe. */
export function CoverPick({
  images,
  current,
  tall,
}: {
  images: Images;
  current: string | null;
  tall?: boolean;
}) {
  const t = useT();
  const old = images.dropped || images.list.length ? null : current;
  return (
    <>
      {old && (
        <img
          src={mediaUrl(old)}
          alt={t('imagePreview')}
          className={`rounded-lg border border-line object-cover ${tall ? 'aspect-3/4 w-32' : 'h-28 w-full'}`}
        />
      )}
      <Picked images={images} />
      <div className="flex flex-wrap gap-2">
        <PickButton images={images}>{t(old ? 'changeCover' : 'addCover')}</PickButton>
        {old && (
          <button type="button" className="btn-ghost" onClick={() => images.setDropped(true)}>
            {t('removeCover')}
          </button>
        )}
      </div>
    </>
  );
}

/** Imagens publicadas: uma aparece inteira; várias, em grade. Clicar abre em tela cheia. */
export function Gallery({ images, by }: { images: Picture[]; by: string }) {
  const t = useT();
  const [open, setOpen] = useState<number | null>(null);
  if (!images.length) return null;
  const alt = (n: number) =>
    `${t('imageBy')} ${by}${images.length > 1 ? ` (${n + 1}/${images.length})` : ''}`;
  return (
    <>
      <ul className={`mt-2 grid max-w-2xl gap-1.5 ${images.length > 1 ? 'grid-cols-2' : ''}`}>
        {images.map((i, n) => (
          <li key={i.id} className="min-w-0">
            <button
              type="button"
              className="block max-w-full overflow-hidden rounded-lg border border-line transition-colors duration-300 hover:border-lime/60"
              onClick={() => setOpen(n)}
            >
              <img
                src={mediaUrl(i.id)}
                width={i.width}
                height={i.height}
                alt={alt(n)}
                loading="lazy"
                className={
                  images.length > 1
                    ? 'aspect-4/3 w-full object-cover'
                    : 'h-auto max-h-96 w-auto max-w-full object-contain'
                }
              />
            </button>
          </li>
        ))}
      </ul>
      {open !== null && (
        <Viewer images={images} at={open} onMove={setOpen} onClose={() => setOpen(null)} alt={alt} />
      )}
    </>
  );
}
function Viewer({
  images,
  at,
  onMove,
  onClose,
  alt,
}: {
  images: Picture[];
  at: number;
  onMove: (n: number) => void;
  onClose: () => void;
  alt: (n: number) => string;
}) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  const image = images[at];
  const step = (by: number) => onMove((at + by + images.length) % images.length);
  if (!image) return null;
  const round = 'absolute grid size-12 place-items-center rounded-full bg-panel/90 hover:text-lime';
  return (
    <dialog
      ref={ref}
      aria-label={alt(at)}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      onKeyDown={(e) => {
        if (images.length < 2) return;
        if (e.key === 'ArrowRight') step(1);
        if (e.key === 'ArrowLeft') step(-1);
      }}
      className="m-auto max-h-none max-w-none bg-transparent p-0 text-text backdrop:bg-black/90"
    >
      <img
        key={image.id}
        src={mediaUrl(image.id)}
        width={image.width}
        height={image.height}
        alt={alt(at)}
        className="rise h-auto max-h-[92dvh] w-auto max-w-[96vw] rounded-lg object-contain"
      />
      <button
        className={`${round} top-2 right-2`}
        aria-label={t('close')}
        onClick={() => ref.current?.close()}
      >
        <X size={22} />
      </button>
      {images.length > 1 && (
        <>
          <button
            className={`${round} top-1/2 left-2 -translate-y-1/2`}
            aria-label={t('prevPage')}
            onClick={() => step(-1)}
          >
            <ChevronLeft size={24} />
          </button>
          <button
            className={`${round} top-1/2 right-2 -translate-y-1/2`}
            aria-label={t('nextPage')}
            onClick={() => step(1)}
          >
            <ChevronRight size={24} />
          </button>
        </>
      )}
    </dialog>
  );
}
