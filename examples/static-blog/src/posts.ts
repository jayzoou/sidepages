import posts from './posts.json'
export type Post = (typeof posts)[number]
export type Summary = Omit<Post, 'paragraphs'>
export default posts
