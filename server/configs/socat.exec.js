module.exports = (_, [address, options]) => {
  if (
    typeof address !== 'string' &&
    (typeof options !== 'object' || typeof options !== 'undefined')
  ) {
    return ['echo', ['Invliad request: ', address, JSON.stringify(options)]]
  }
  options = options ?? {}
  const addressSegs = [address]
  if (options.pty) {
    addressSegs.push(`pty,ctty`)
  }
  address = addressSegs.join(',')
  console.log(address)
  const secAddr = options.secAddr === true
  return ['socat', secAddr ? ['STDIO', address] : [address, 'STDIO']]
}
