// 상담 진입 판단: 어느 화면을 보여 줄지, 주소에 실린 값을 어떻게 읽는지, 리포트 · 허브가 어디로 보내는지.
// (docs/plan/stage2_plan.md 2-5 · P12, user_flow_spec.md §8 · §9)
import { describe, expect, test } from "bun:test";
import { getHubCards, getPersonaDisplay } from "../lib/chatDisplay";
import { chatPath, entryStage, readEntryParams } from "../lib/chatEntry";
import { PERSONA_IDS } from "../lib/chatStorage";
import { COUNSELORS, TYPE_CODES, flowCopy, reportSections } from "../lib/content";
import { proxy } from "../proxy";
import { NextRequest } from "next/server";

const query = (text: string) => new URLSearchParams(text);

describe("entryStage — 상담사 주소로 들어왔을 때 보여 줄 화면", () => {
  test("기기 값을 읽기 전에는 아무것도 판단하지 않는다", () => {
    for (const ageGroup of [null, "14plus", "under14"] as const) {
      for (const hasResult of [true, false]) {
        expect(entryStage({ ready: false, ageGroup, hasResult })).toBe("loading");
      }
    }
  });

  test("결과가 없으면 유형 게이트, 확인 전이면 첫 진입 안내, 둘 다 있으면 대화", () => {
    expect(entryStage({ ready: true, ageGroup: null, hasResult: false })).toBe("typeGate");
    expect(entryStage({ ready: true, ageGroup: "14plus", hasResult: false })).toBe("typeGate");
    expect(entryStage({ ready: true, ageGroup: null, hasResult: true })).toBe("notice");
    expect(entryStage({ ready: true, ageGroup: "14plus", hasResult: true })).toBe("chat");
  });

  test("만 14세 미만 기기는 결과가 있든 없든 대화가 열리지 않는다", () => {
    expect(entryStage({ ready: true, ageGroup: "under14", hasResult: true })).toBe("under14");
    expect(entryStage({ ready: true, ageGroup: "under14", hasResult: false })).toBe("under14");
  });

  test("대화가 열리는 경우는 하나뿐이다", () => {
    const open: string[] = [];
    for (const ready of [true, false]) {
      for (const ageGroup of [null, "14plus", "under14"] as const) {
        for (const hasResult of [true, false]) {
          if (entryStage({ ready, ageGroup, hasResult }) === "chat") open.push(`${ready}/${ageGroup}/${hasResult}`);
        }
      }
    }
    expect(open).toEqual(["true/14plus/true"]);
  });
});

describe("readEntryParams — 주소 뒤의 값", () => {
  test("추천 질문 번호와 상대 유형을 읽는다", () => {
    expect(readEntryParams(query("starter=2&partner=ENFJ"), "relationship", 4)).toEqual({
      starterIndex: 2,
      partnerTypeCode: "ENFJ",
    });
    expect(readEntryParams(query("starter=0"), "career", 4)).toEqual({ starterIndex: 0, partnerTypeCode: null });
    expect(readEntryParams(query(""), "growth", 4)).toEqual({ starterIndex: null, partnerTypeCode: null });
  });

  test("추천 질문 번호: 한 자리 숫자이고 있는 질문일 때만", () => {
    for (const value of ["4", "9", "10", "-1", "1.5", "01", " 1", "1 ", "one", "", "0x1", "１"]) {
      expect(readEntryParams(query(`starter=${encodeURIComponent(value)}`), "career", 4).starterIndex, value).toBeNull();
    }
    expect(readEntryParams(query("starter=3"), "career", 4).starterIndex).toBe(3);
    expect(readEntryParams(query("starter=3"), "career", 3).starterIndex).toBeNull();
    // 같은 이름이 두 번 오면 앞의 것만 본다
    expect(readEntryParams(query("starter=1&starter=2"), "career", 4).starterIndex).toBe(1);
  });

  test("상대 유형: 16유형 코드 그대로일 때만, 관계 상담사에게만", () => {
    for (const code of TYPE_CODES) {
      expect(readEntryParams(query(`partner=${code}`), "relationship", 4).partnerTypeCode).toBe(code);
      expect(readEntryParams(query(`partner=${code}`), "career", 4).partnerTypeCode).toBeNull();
      expect(readEntryParams(query(`partner=${code}`), "growth", 4).partnerTypeCode).toBeNull();
    }
    for (const value of ["enfj", "Enfj", "ENFX", "ENFJ ", "ENFJJ", "", "__proto__", "constructor", "toString", "<script>"]) {
      expect(
        readEntryParams(query(`partner=${encodeURIComponent(value)}`), "relationship", 4).partnerTypeCode,
        value
      ).toBeNull();
    }
  });
});

describe("chatPath — 상담사 대화 주소", () => {
  test("값이 있을 때만 붙인다. 상대 유형은 관계 상담사에게만", () => {
    expect(chatPath("career")).toBe("/chat/career");
    expect(chatPath("career", { starterIndex: 0 })).toBe("/chat/career?starter=0");
    expect(chatPath("relationship", { partnerTypeCode: "ENFJ" })).toBe("/chat/relationship?partner=ENFJ");
    expect(chatPath("relationship", { starterIndex: 2, partnerTypeCode: "ENFJ" })).toBe(
      "/chat/relationship?starter=2&partner=ENFJ"
    );
    expect(chatPath("growth", { partnerTypeCode: "ENFJ" })).toBe("/chat/growth");
  });

  test("만든 주소는 다시 읽으면 같은 값이고, 주소 문지기를 그대로 지나간다", () => {
    for (const personaId of PERSONA_IDS) {
      const count = getPersonaDisplay(personaId).starterQuestions.length;
      for (let starterIndex = 0; starterIndex < count; starterIndex += 1) {
        for (const partnerTypeCode of [undefined, ...TYPE_CODES]) {
          const path = chatPath(personaId, { starterIndex, partnerTypeCode });
          const url = new URL(path, "http://localhost");
          expect(url.pathname).toBe(`/chat/${personaId}`);
          expect(readEntryParams(url.searchParams, personaId, count)).toEqual({
            starterIndex,
            partnerTypeCode: personaId === "relationship" ? (partnerTypeCode ?? null) : null,
          });
          const response = proxy(new NextRequest(url));
          expect(response.status, path).toBe(200);
          expect(response.headers.get("x-middleware-next"), path).toBe("1");
        }
      }
    }
  });
});

describe("리포트의 상담 카드가 가리키는 추천 질문", () => {
  const sections = reportSections.sections as { id: string; cta?: { personaId: string; starterIndex: number } }[];

  test("섹션 카드의 번호마다 그 상담사의 추천 질문이 있다", () => {
    const withCta = sections.filter((section) => section.cta);
    expect(withCta.length).toBeGreaterThan(0);
    for (const { id, cta } of withCta) {
      const personaId = PERSONA_IDS.find((value) => value === cta!.personaId);
      expect(personaId, id).toBeDefined();
      const { starterQuestions } = getPersonaDisplay(personaId!);
      const { starterIndex } = readEntryParams(
        new URL(chatPath(personaId!, { starterIndex: cta!.starterIndex }), "http://localhost").searchParams,
        personaId!,
        starterQuestions.length
      );
      expect(starterIndex, id).toBe(cta!.starterIndex);
      expect(starterQuestions[starterIndex!], id).toBeTruthy();
    }
  });
});

describe("상담 허브 카드", () => {
  const cards = getHubCards();

  test("상담사 셋이 정해진 순서로 있고, 담당 범위와 추천 질문이 하나씩 있다", () => {
    expect(cards.map((card) => card.id)).toEqual(COUNSELORS.map((counselor) => counselor.id));
    for (const card of cards) {
      const counselor = COUNSELORS.find(({ id }) => id === card.id)!;
      expect(card).toMatchObject(counselor);
      expect(card.summary).toBe(reportSections.finalCta.cards.find(({ personaId }) => personaId === card.id)!.summary);
      expect(getPersonaDisplay(card.id).starterQuestions).toContain(card.starter);
    }
  });

  test("보여 줄 추천 질문 번호가 상담사마다 있고 범위 안이다", () => {
    const starterIndex = flowCopy.chatHub.starterIndex as Record<string, number>;
    expect(Object.keys(starterIndex).sort()).toEqual([...PERSONA_IDS].sort());
    for (const personaId of PERSONA_IDS) {
      const index = starterIndex[personaId]!;
      expect(Number.isInteger(index)).toBe(true);
      expect(getPersonaDisplay(personaId).starterQuestions[index]).toBeTruthy();
    }
  });

  test("허브 문구의 자리 표시는 꽃 이름과 유형 코드뿐이다", () => {
    const places = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]);
    expect(places(flowCopy.chatHub.subline)).toEqual(["flower"]);
    expect(places(flowCopy.chatHub.myFlower)).toEqual(["flower", "typeCode"]);
    expect(places(flowCopy.chatHub.heading)).toEqual([]);
  });
});

describe("만 14세 미만 화면", () => {
  test("안내할 상담 자원이 있고 누르면 연결되는 연락처가 있다", async () => {
    const { findResource } = await import("../lib/chatDisplay");
    const { actionHref } = await import("../lib/chatSafety");
    const youth = findResource(flowCopy.under14.resourceName);
    expect(youth).toBeDefined();
    expect((youth!.actions ?? []).map(actionHref)).toEqual(["tel:1388", "sms:1388"]);
  });
});
