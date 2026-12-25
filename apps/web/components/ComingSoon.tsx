import { ButtonLink } from "@/components/Button";
import { Notice } from "@/components/Notice";
import { flowCopy } from "@/lib/content";

/** 아직 없는 화면의 자리 표시. 제목만 화면마다 다르다 */
export function ComingSoon({ title }: { title: string }) {
  const { placeholder } = flowCopy;
  return (
    <Notice title={title} lines={[placeholder.title, placeholder.body]}>
      <ButtonLink href="/" variant="secondary">
        {placeholder.homeButton}
      </ButtonLink>
    </Notice>
  );
}
