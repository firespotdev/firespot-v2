'use client'

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PostEngagementApi, type PostEngagement } from './postEngagementApi'

export const postEngagementKey = (postId: string) => ['post-engagement', postId]
const postCommentsKey = (postId: string) => ['post-comments', postId]

export const usePostEngagement = (postId?: string) =>
  useQuery({
    queryKey: postEngagementKey(postId ?? ''),
    queryFn: () => PostEngagementApi.get(postId!),
    enabled: Boolean(postId),
  })

/** Reposts or undoes it; the count moves at once and the feed reorders. */
export const useSetReposted = (postId: string) => {
  const client = useQueryClient()
  const key = postEngagementKey(postId)
  return useMutation({
    mutationFn: (reposted: boolean) => PostEngagementApi.setReposted(postId, reposted),
    onMutate: async (reposted) => {
      await client.cancelQueries({ queryKey: key })
      const previous = client.getQueryData<PostEngagement>(key)
      if (previous) {
        client.setQueryData<PostEngagement>(key, {
          ...previous,
          reposted,
          repostCount: Math.max(previous.repostCount + (reposted ? 1 : -1), 0),
        })
      }
      return { previous }
    },
    onError: (_error, _reposted, context) => {
      if (context?.previous) client.setQueryData(key, context.previous)
    },
    onSuccess: (engagement) => client.setQueryData(key, engagement),
    onSettled: () => client.invalidateQueries({ queryKey: ['posts-feed'] }),
  })
}

export const usePostComments = (postId?: string) =>
  useQuery({
    queryKey: postCommentsKey(postId ?? ''),
    queryFn: () => PostEngagementApi.comments(postId!),
    enabled: Boolean(postId),
  })

const useRefreshComments = (postId: string) => {
  const client = useQueryClient()
  return () => {
    client.invalidateQueries({ queryKey: postCommentsKey(postId) })
    client.invalidateQueries({ queryKey: postEngagementKey(postId) })
  }
}

export const useAddPostComment = (postId: string) => {
  const refresh = useRefreshComments(postId)
  return useMutation({
    mutationFn: (text: string) => PostEngagementApi.addComment(postId, text),
    onSuccess: refresh,
  })
}

export const useDeletePostComment = (postId: string) => {
  const refresh = useRefreshComments(postId)
  return useMutation({
    mutationFn: (commentId: string) => PostEngagementApi.deleteComment(postId, commentId),
    onSuccess: refresh,
  })
}
