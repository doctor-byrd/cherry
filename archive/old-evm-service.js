import EventEmitter from 'events';
import { createPublicClient, createWalletClient, http, parseUnits, formatUnits, erc20Abi } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { hardhat } from 'viem/chains';
import { ENV } from '../utils/env.js';

const stablecoinABI = erc20Abi;

export class EVMService extends EventEmitter {
  constructor(options = {}) {
    super();
    this.rpcUrl = options.rpcUrl || ENV.RPC_URL || 'http://127.0.0.1:8545';
    this.chain = options.chain || hardhat;
    this.contracts = options.contracts || {};

    this.publicClient = createPublicClient({
      chain: this.chain,
      transport: http(this.rpcUrl),
    });

    if (options.privateKey) {
      this.account = privateKeyToAccount(options.privateKey);
      this.walletClient = createWalletClient({
        account: this.account,
        chain: this.chain,
        transport: http(this.rpcUrl),
      });
    } else {
      this.account = null;
      this.walletClient = null;
    }

    this._stablecoinDecimals = null;
    this._startBlockListener();
  }

  async _startBlockListener() {
    try {
      this.publicClient.watchBlocks({
        onBlock: (block) => this.emit('block', block),
        onError: (error) => this.emit('error', { type: 'blockListener', error }),
      });
    } catch (error) {
      this.emit('error', { type: 'blockListener', error });
    }
  }

  getContract(name) {
    const contract = this.contracts[name];
    if (!contract) throw new Error(`Contract '${name}' not found`);
    return contract;
  }

  async readContract(contractName, functionName, args = []) {
    const { address, abi } = typeof contractName === 'string'
      ? this.getContract(contractName)
      : contractName;
    return this.publicClient.readContract({ address, abi, functionName, args });
  }

  async writeContract(contractName, functionName, args = [], options = {}) {
    if (!this.walletClient) throw new Error('No wallet client available');
    const { address, abi } = this.getContract(contractName);
    const { request } = await this.publicClient.simulateContract({
      address,
      abi,
      functionName,
      args,
      account: this.account,
      ...options,
    });
    const hash = await this.walletClient.writeContract(request);
    this.emit('transactionSent', { hash, functionName, args });
    return hash;
  }

  async waitForTransaction(hash) {
    const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
    this.emit('transactionConfirmed', receipt);
    return receipt;
  }

  async getStablecoinDecimals() {
    if (this._stablecoinDecimals === null) {
      this._stablecoinDecimals = await this.readContract('stablecoin', 'decimals');
    }
    return this._stablecoinDecimals;
  }

  // Utility
  formatAmount(amount, decimals = 18) {
    return formatUnits(BigInt(amount), decimals);
  }

  parseAmount(amount, decimals = 18) {
    return parseUnits(amount.toString(), decimals);
  }
}

let evm = null;

export async function getEVMService() {
  if (!evm) {
    evm = new EVMService({
      privateKey: ENV.PLATFORM_PRIVATE_KEY,
      rpcUrl: ENV.RPC_URL,
      contracts: {
        stablecoin: {
          address: ENV.STABLECOIN_CONTRACT_ADDRESS,
          abi: stablecoinABI,
        },
      },
    });
  }
  return evm;
}