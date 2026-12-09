import { apiClient } from '@/lib/utils/axios'

export const POST_COMMENT_MAX = 300

export interface PostEngagement {
  saveCount: number
  repostCount: number
  commentCount: number
  reposted: boolean
}

export interface PostCommentAuthor {
  _id: string
  name: string
  imageUrl?: string
  location?: string
}

export interface PostComment {
  _id: string
  text: string
  createdAt: string
  author: PostCommentAuthor | null
  canDelete: boolean
}

export interface PostCommentsResponse {
  data: PostComment[]
  meta: { total: number; limit: number }
}

export const PostEngagementApi = {
  get: async (postId: string): Promise<PostEngagement> => {
    const { data } = await apiClient.get<PostEngagement>(`/posts/${postId}/engagement`)
    return data
  },

  setReposted: async (postId: string, reposted: boolean): Promise<PostEngagement> => {
    const url = `/posts/${postId}/repost`
    const { data } = reposted
      ? await apiClient.post<PostEngagement>(url)
      : await apiClient.delete<PostEngagement>(url)
    return data
  },

  comments: async (postId: string): Promise<PostCommentsResponse> => {
    const { data } = await apiClient.get<PostCommentsResponse>(`/posts/${postId}/comments`)
    return data
  },

  addComment: async (postId: string, text: string): Promise<PostComment> => {
    const { data } = await apiClient.post<PostComment>(`/posts/${postId}/comments`, { text })
    return data
  },

  deleteComment: async (postId: string, commentId: string) => {
    await apiClient.delete(`/posts/${postId}/comments/${commentId}`)
  },
}
