import { Nova_Mono } from "next/font/google";
import { PortfolioContainer } from "@/components/portfolio";
import { JsonLd } from "@/components/common";
import { homeStructuredData } from "@/lib/structuredData";
import { caveat, rubik } from "@/lib/fonts";

export type { GalleryItem } from "@/data/portfolio/types";

const novaMono = Nova_Mono({
  subsets: ["latin"],
  weight: "400",
});

export default function Home() {
  return (
    <>
      <JsonLd data={homeStructuredData()} />
      <PortfolioContainer
        novaMonoClass={novaMono.className}
        caveatClass={caveat.className}
        rubikClass={rubik.className}
      />
    </>
  );
}