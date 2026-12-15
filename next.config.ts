import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  serverExternalPackages: ['@napi-rs/canvas', 'unpdf'],
  async headers() {
    return [{
      source: '/lyceo-sw.js',
      headers: [
        { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
        { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
        { key: 'Service-Worker-Allowed', value: '/' },
      ],
    }]
  },
  // A course's Knowledge Tree was the Knowledge Map, at /knowledge-map. Links saved from then (a bookmark, a tab left
  // open, a message) are sent on to where it lives now, with whatever they carried after the "?".
  async redirects() {
    return [
      { source: '/courses/:id(\\d+)/knowledge-map', destination: '/courses/:id/knowledge-tree', permanent: false },
    ]
  },
  async rewrites() {
    return [
      { source: '/professors', destination: '/workspaces/professors/index.html' },
      { source: '/professors/login', destination: '/workspaces/professors/login.html' },
      { source: '/professors/classroom', destination: '/workspaces/professors/classroom.html' },
      { source: '/business', destination: '/workspaces/business/index.html' },
      { source: '/business/login', destination: '/workspaces/business/login.html' },
    ]
  },
}

export default nextConfig
