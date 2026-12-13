"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  resolveOptimizedImage,
  type ImageVariant,
} from "@/lib/imageVariants";

export interface CustomImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet"> {
  src: string;
  alt: string;
  width?: number | string;
  height?: number | string;
  fill?: boolean;
  priority?: boolean;
  quality?: number;
  sizes?: string;
  srcSet?: string;
  className?: string;
  style?: React.CSSProperties;
  variant?: ImageVariant;
}

export function Image({
  src,
  alt,
  width,
  height,
  fill = false,
  priority = false,
  quality: _quality, // Next.js互換性のためのプロパティ（内部では使用しない）
  sizes,
  srcSet: customSrcSet,
  className = "",
  style,
  loading,
  decoding,
  variant = "auto",
  onLoad,
  onError,
  ...rest
}: CustomImageProps) {
  // Next.js の Image と API 互換にするため受け取るが、最適化はビルド時に済んでいる
  void _quality;

  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);

  const { defaultSrc, srcSet: autoSrcSet } = resolveOptimizedImage(
    src,
    variant,
  );
  const finalSrcSet = customSrcSet || autoSrcSet;

  const computedLoading = priority ? "eager" : loading || "lazy";
  const computedDecoding = priority ? "sync" : decoding || "async";
  const fetchPriority = priority ? ("high" as const) : undefined;

  useEffect(() => {
    if (imgRef.current?.complete) {
      setIsLoaded(true);
    }
  }, [defaultSrc]);

  const fillStyle: React.CSSProperties = fill
    ? {
        position: "absolute",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        objectFit: (style?.objectFit as React.CSSProperties["objectFit"]) || "cover",
      }
    : {};

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    setIsLoaded(true);
    onLoad?.(e);
  };

  const handleError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    // 読み込みに失敗しても透明のままにせず、alt テキストを表示する
    setHasError(true);
    onError?.(e);
  };

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={imgRef}
      src={defaultSrc}
      srcSet={finalSrcSet}
      sizes={sizes}
      alt={alt}
      width={!fill ? width : undefined}
      height={!fill ? height : undefined}
      loading={computedLoading}
      decoding={computedDecoding}
      fetchPriority={fetchPriority}
      className={`transition-opacity duration-300 ${
        isLoaded || hasError || priority ? "opacity-100" : "opacity-0"
      } ${className}`}
      style={{
        ...fillStyle,
        ...style,
      }}
      onLoad={handleLoad}
      onError={handleError}
      {...rest}
    />
  );
}

export default Image;
