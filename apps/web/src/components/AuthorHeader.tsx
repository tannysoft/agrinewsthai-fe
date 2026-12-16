import Link from "next/link";
import { Img } from "@/components/Img";
import { getMediaImage, type WPMedia } from "@/lib/wp";

/** Top of /author/{slug}: photo (or initial), display name, bio and story count. */
export function AuthorHeader({
  name,
  bio,
  avatar,
  total,
  page,
}: {
  name: string;
  bio?: string;
  avatar?: WPMedia | null;
  total?: number;
  page?: number;
}) {
  const img = avatar ? getMediaImage(avatar, name, "medium") : null;
  return (
    <section className="border-b border-line bg-field">
      <div className="mx-auto max-w-[1400px] px-4 md:px-6 py-10 md:py-14">
        <nav aria-label="breadcrumb" className="text-sm text-ink-3">
          <Link href="/" className="hover:text-leaf">หน้าแรก</Link>
          <span className="mx-2" aria-hidden>/</span>
          <span>ผู้เขียน</span>
        </nav>
        <div className="mt-5 flex items-center gap-5 md:gap-7">
          <div className="relative size-20 md:size-28 shrink-0 overflow-hidden rounded-full bg-sprout/20 ring-4 ring-white">
            {img ? (
              <Img img={img} sizes="112px" fill priority className="object-cover" />
            ) : (
              <span aria-hidden className="absolute inset-0 grid place-items-center font-heading font-bold text-3xl md:text-4xl text-leaf">
                {Array.from(name.trim())[0] ?? "?"}
              </span>
            )}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink-3">ผู้เขียน</p>
            <h1 className="mt-1 font-heading font-bold text-3xl md:text-[2.75rem] leading-[1.35] text-leaf break-words">{name}</h1>
            {(typeof total === "number" || (page && page > 1)) && (
              <p className="mt-1 text-sm text-ink-3">
                {typeof total === "number" && total > 0 && <>เขียนไว้ {total.toLocaleString("th-TH")} เรื่อง</>}
                {page && page > 1 && <span className="ml-3">หน้า {page}</span>}
              </p>
            )}
          </div>
        </div>
        {bio && <p className="mt-6 max-w-2xl text-lg leading-relaxed text-ink-2 whitespace-pre-line">{bio}</p>}
      </div>
    </section>
  );
}
