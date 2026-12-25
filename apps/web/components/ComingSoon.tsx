import Image from "next/image";
import { ButtonLink } from "@/components/Button";
import { characterSrc, flowCopy } from "@/lib/content";

/** 아직 없는 화면의 자리 표시. 제목만 화면마다 다르다 */
export function ComingSoon({ title }: { title: string }) {
  const { placeholder } = flowCopy;
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 px-gutter py-10 text-center">
      <Image src={characterSrc("um")} alt="" width={84} height={84} unoptimized />
      <h1 className="type-screen-title">{title}</h1>
      <div>
        <p>{placeholder.title}</p>
        <p className="text-text-sub">{placeholder.body}</p>
      </div>
      <ButtonLink href="/" variant="secondary" className="mt-2">
        {placeholder.homeButton}
      </ButtonLink>
    </main>
  );
}
