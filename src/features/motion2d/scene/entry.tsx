/*
 * Remotion render to'plamining kirish nuqtasi (faqat serverdagi MP4 render uchun; brauzer ilovasi buni import qilmaydi).
 * O'lcham tanlangan ekran nisbatidan olinadi.
 */
/* eslint-disable react-refresh/only-export-components -- Remotion kirish fayli: HMR bu yerda ishlatilmaydi */
import { Composition, registerRoot } from "remotion";
import { Editora2D } from "./Editora2D";
import { DURATION, FPS, SIZES, type Motion2dProps } from "./types";

const DEFAULTS: Motion2dProps = {
  template: "kinetic",
  ratio: "9:16",
  title: "EDITORA AI",
  subtitle: "",
  items: [],
  accent: "#c8102e",
  background: "#0b0b0f",
  text: "#ffffff",
};

function Root() {
  return (
    <Composition
      id="Editora2D"
      component={Editora2D}
      durationInFrames={DURATION}
      fps={FPS}
      width={1080}
      height={1920}
      defaultProps={DEFAULTS}
      calculateMetadata={({ props }) => SIZES[props.ratio] ?? SIZES["9:16"]}
    />
  );
}

registerRoot(Root);
