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
  webpack: (config, { dev, isServer }) => {
    if (dev && !isServer) {
      // PDF.js bundles its own webpack runtime, which conflicts with Next's eval wrapper.
      const sourceMaps = config.plugins.find(plugin => plugin?.constructor.name === "EvalSourceMapDevToolPlugin");
      if (sourceMaps) sourceMaps.options.exclude = /[\\/]pdfjs-dist[\\/]/;
    }
    // Fixes module not found canvas error
    config.resolve.alias.canvas = false;
    return config;
  }
};

export default nextConfig;
