/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Serve any future raster images as AVIF/WebP (next/image negotiates the
  // best format the browser supports and falls back automatically).
  images: {
    formats: ["image/avif", "image/webp"],
  },
};

export default nextConfig;
