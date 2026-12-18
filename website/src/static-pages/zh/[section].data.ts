import type { Section } from '../../components/Sections'
const sections: Section[] = ['docs', 'examples', 'benchmarks', 'playground', 'blog']
export const getStaticPaths = () =>
  sections.map((section) => ({ params: { section }, props: { zh: true, section } }))
