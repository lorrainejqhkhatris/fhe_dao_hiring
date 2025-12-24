pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract DAOHiring is ZamaEthereumConfig {
    
    struct HiringData {
        string candidateId;                    
        euint32 encryptedSalary;        
        uint256 publicExperience;          
        uint256 publicSkills;          
        string role;            
        address creator;               
        uint256 timestamp;             
        uint32 decryptedSalary; 
        bool isVerified; 
    }
    

    mapping(string => HiringData) public hiringData;
    
    string[] public candidateIds;
    
    event HiringDataCreated(string indexed candidateId, address indexed creator);
    event DecryptionVerified(string indexed candidateId, uint32 decryptedSalary);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createHiringData(
        string calldata candidateId,
        string calldata role,
        externalEuint32 encryptedSalary,
        bytes calldata inputProof,
        uint256 publicExperience,
        uint256 publicSkills,
        string calldata description
    ) external {
        require(bytes(hiringData[candidateId].candidateId).length == 0, "Candidate data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedSalary, inputProof)), "Invalid encrypted input");
        
        hiringData[candidateId] = HiringData({
            candidateId: candidateId,
            encryptedSalary: FHE.fromExternal(encryptedSalary, inputProof),
            publicExperience: publicExperience,
            publicSkills: publicSkills,
            role: role,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedSalary: 0,
            isVerified: false
        });
        
        FHE.allowThis(hiringData[candidateId].encryptedSalary);
        
        FHE.makePubliclyDecryptable(hiringData[candidateId].encryptedSalary);
        
        candidateIds.push(candidateId);
        
        emit HiringDataCreated(candidateId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata candidateId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(hiringData[candidateId].candidateId).length > 0, "Candidate data does not exist");
        require(!hiringData[candidateId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(hiringData[candidateId].encryptedSalary);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        hiringData[candidateId].decryptedSalary = decodedValue;
        hiringData[candidateId].isVerified = true;
        
        emit DecryptionVerified(candidateId, decodedValue);
    }
    
    function getEncryptedSalary(string calldata candidateId) external view returns (euint32) {
        require(bytes(hiringData[candidateId].candidateId).length > 0, "Candidate data does not exist");
        return hiringData[candidateId].encryptedSalary;
    }
    
    function getHiringData(string calldata candidateId) external view returns (
        string memory role,
        uint256 publicExperience,
        uint256 publicSkills,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedSalary
    ) {
        require(bytes(hiringData[candidateId].candidateId).length > 0, "Candidate data does not exist");
        HiringData storage data = hiringData[candidateId];
        
        return (
            data.role,
            data.publicExperience,
            data.publicSkills,
            data.role,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedSalary
        );
    }
    
    function getAllCandidateIds() external view returns (string[] memory) {
        return candidateIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}