import { articles } from '../../content/posts'
export const getStaticPaths = () => articles(false)
