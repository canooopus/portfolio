"use client";

import { useSyncExternalStore } from "react";
import { Image } from "@/components/common/Image";
import Link from "next/link";

interface IntroTextProps {
  novaMonoClass: string;
  rubikClass: string;
}

// ここに生年月日を設定してください
const BIRTH_DATE = { year: 2011, month: 7, day: 22 };

function calculateAge(year: number, month: number, day: number): number {
  const today = new Date();
  let age = today.getFullYear() - year;
  const monthDiff = today.getMonth() + 1 - month;
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < day)) {
    age--;
  }
  return age;
}

// 購読は不要なため空の関数をコンポーネント外に定義
const emptySubscribe = () => () => {};

export function IntroText({ novaMonoClass, rubikClass }: IntroTextProps) {
  const age = useSyncExternalStore(
    emptySubscribe,
    () => calculateAge(BIRTH_DATE.year, BIRTH_DATE.month, BIRTH_DATE.day), // クライアント側で計算
    () => null, // サーバー側・ハイドレーション時は null
  );

  // 年齢に応じた英語の冠詞（a / an）を判定
  const article =
    age !== null && (age === 11 || age === 18 || String(age).startsWith("8"))
      ? "an"
      : "a";

  return (
    <div className={`space-y-8 w-full ${rubikClass}`}>
      <p>
        I’m Canooopus, {article} {age !== null ? `${age}-year-old ` : ""}
        developer & designer from Japan. I just build what I want to build
        independently.
      </p>

      <p>
        I’m currently working on
        <Link
          href="https://robopro2.com/app/nagasima/LINE/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 align-middle ml-1 mb-1 hover:opacity-80 transition-opacity underline decoration-1 underline-offset-2"
        >
          <span className="h-[1em] w-[1em] flex items-center">
            <Image
              src="/images/brand/Bond.svg"
              alt=""
              width={100}
              height={100}
              priority
              className="w-full h-full object-contain"
            />
          </span>
          <span className={novaMonoClass}>Bond</span>
        </Link>
        , a browser-based chat app.
      </p>
      <p>
        In my free time, I enjoy photography, exploring new gadgets, and I
        absolutely love{" "}
        <Link
          href="https://radwimps.jp/"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:opacity-80 transition-opacity underline decoration-1 underline-offset-2"
        >
          RADWIMPS
        </Link>
        .
      </p>
    </div>
  );
}
