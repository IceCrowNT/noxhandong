/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [{
      source: "/uploads/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Content-Security-Policy", value: "default-src 'none'; sandbox; frame-ancestors 'self'" },
      ],
    }];
  },
  allowedDevOrigins: ["192.168.1.14"],
  serverExternalPackages: ["pdf-parse", "@napi-rs/canvas", "exceljs"],
  experimental: {
    serverActions: {
      bodySizeLimit: "20mb"
    }
  },
  webpack: (config, { dev }) => {
    if (dev) {
      // Fixes Object.defineProperty error in next 14/15 dev mode with pdfjs-dist
      config.devtool = 'cheap-module-source-map';
    }
    // Fixes module not found canvas error
    config.resolve.alias.canvas = false;
    return config;
  }
};

export default nextConfig;
