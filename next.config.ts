import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  async rewrites() {
    return [
      { source: '/professors', destination: '/workspaces/professors/index.html' },
      { source: '/professors/login', destination: '/workspaces/professors/login.html' },
      { source: '/business', destination: '/workspaces/business/index.html' },
      { source: '/business/login', destination: '/workspaces/business/login.html' },
    ]
  },
}

export default nextConfig
