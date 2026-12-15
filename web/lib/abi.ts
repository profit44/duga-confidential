export const marketAbi = [
  { type: 'function', name: 'marketCount', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'getMarket', stateMutability: 'view', inputs: [{ type: 'uint256', name: 'id' }], outputs: [
    { type: 'string', name: 'question' }, { type: 'string', name: 'category' }, { type: 'uint64', name: 'closeTime' },
    { type: 'address', name: 'resolver' }, { type: 'address', name: 'creator' }, { type: 'uint8', name: 'status' },
    { type: 'bool', name: 'outcomeYes' }, { type: 'uint32', name: 'betCount' }, { type: 'uint64', name: 'clearYes' }, { type: 'uint64', name: 'clearNo' } ] },
  { type: 'function', name: 'getEncryptedPools', stateMutability: 'view', inputs: [{ type: 'uint256', name: 'id' }], outputs: [
    { type: 'bytes32', name: 'yesPool' }, { type: 'bytes32', name: 'noPool' }, { type: 'bytes32', name: 'packedTotals' } ] },
  { type: 'function', name: 'getPosition', stateMutability: 'view', inputs: [{ type: 'uint256', name: 'id' }, { type: 'address', name: 'bettor' }], outputs: [
    { type: 'bytes32', name: 'yes' }, { type: 'bytes32', name: 'no' }, { type: 'bytes32', name: 'payout' }, { type: 'bool', name: 'exists' }, { type: 'bool', name: 'claimed' } ] },
  { type: 'function', name: 'createMarket', stateMutability: 'nonpayable', inputs: [{ type: 'string', name: 'question' }, { type: 'string', name: 'category' }, { type: 'uint64', name: 'closeTime' }, { type: 'address', name: 'resolver' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'placeBet', stateMutability: 'nonpayable', inputs: [{ type: 'uint256', name: 'id' }, { type: 'bytes32', name: 'side' }, { type: 'bytes32', name: 'amount' }, { type: 'bytes', name: 'inputProof' }], outputs: [] },
  { type: 'function', name: 'resolve', stateMutability: 'nonpayable', inputs: [{ type: 'uint256', name: 'id' }, { type: 'bool', name: 'outcomeYes' }], outputs: [] },
  { type: 'function', name: 'publishTotals', stateMutability: 'nonpayable', inputs: [{ type: 'uint256', name: 'id' }, { type: 'bytes', name: 'abiEncodedCleartexts' }, { type: 'bytes', name: 'decryptionProof' }], outputs: [] },
  { type: 'function', name: 'claim', stateMutability: 'nonpayable', inputs: [{ type: 'uint256', name: 'id' }], outputs: [{ type: 'bytes32' }] },
] as const;

export const tokenAbi = [
  { type: 'function', name: 'faucet', stateMutability: 'nonpayable', inputs: [], outputs: [] },
  { type: 'function', name: 'confidentialBalanceOf', stateMutability: 'view', inputs: [{ type: 'address', name: 'account' }], outputs: [{ type: 'bytes32' }] },
  { type: 'function', name: 'setOperator', stateMutability: 'nonpayable', inputs: [{ type: 'address', name: 'operator' }, { type: 'uint48', name: 'until' }], outputs: [] },
  { type: 'function', name: 'isOperator', stateMutability: 'view', inputs: [{ type: 'address', name: 'holder' }, { type: 'address', name: 'spender' }], outputs: [{ type: 'bool' }] },
] as const;

export const resolverAbi = [
  { type: 'function', name: 'settle', stateMutability: 'nonpayable', inputs: [{ type: 'uint256', name: 'id' }], outputs: [] },
] as const;
