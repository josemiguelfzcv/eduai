import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: '/professors', destination: '/workspaces/professors/index.html' },
      { source: '/business', destination: '/workspaces/business/index.html' },
    ]
  },
}

export default nextConfig
