export default ({ json, equal }) => {
  const expected = ['stale','same-reviewer','accept','dirty','missing','author','rejected']
  equal('交付数量', Array.isArray(json) ? json.length : null, expected.length)
  expected.forEach((status,i) => {
    const id = 'abcdefg'[i]
    equal('交付 '+id, json?.[i], {id,status})
  })
}
