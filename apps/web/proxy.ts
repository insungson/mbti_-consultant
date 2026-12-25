import { NextResponse, type NextRequest } from "next/server";

// 유형 코드 주소(/types/[code] · /result/[code])의 문지기.
// 미리 만들어 둔 16유형 주소만 화면으로 보낸다. 그 밖의 값이 화면까지 가면 Next.js 가 그 결과('찾을 수 없음' 등)를
// 디스크의 경로 캐시(.next/server/route-cache)에 저장하는데,
// - 대소문자를 구분하지 않는 파일 시스템(macOS = 운영 서버)에서는 /types/infp 의 결과가 /types/INFP 의 자리를 차지해
//   멀쩡한 유형 페이지가 '찾을 수 없음'으로 바뀌고,
// - 아무 주소나 넣으면 캐시 파일이 끝없이 늘어난다.
// 그래서 여기서 먼저 거른다: 소문자로 적은 주소는 바른 주소로 보내고, 16유형이 아니면 바로 '찾을 수 없음'을 돌려준다.
// 유형 코드는 네 글자의 조합 16가지가 전부다(apps/web/test/content.test.ts 가 꽃 파일과 맞는지 확인한다).
const TYPE_CODE = /^[EI][SN][TF][JP]$/;
// Next.js 가 같은 화면의 데이터를 받을 때 붙이는 꼬리
const DATA_SUFFIX = /\.(?:prefetch\.rsc|rsc|segments)$/;

export function proxy(request: NextRequest) {
  const [, section, segment = ""] = request.nextUrl.pathname.split("/");
  const code = segment.replace(DATA_SUFFIX, "");
  if (TYPE_CODE.test(code)) return NextResponse.next();

  const upper = segment.toUpperCase();
  if (TYPE_CODE.test(upper)) {
    const url = request.nextUrl.clone();
    url.pathname = `/${section}/${upper}`;
    return NextResponse.redirect(url, 308);
  }
  return NextResponse.rewrite(new URL("/_not-found", request.url), { status: 404 });
}

export const config = {
  matcher: ["/types/:path+", "/result/:path+"],
};
