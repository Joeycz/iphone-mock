import CoreMedia
import Foundation
import ReplayKit
import VideoToolbox

final class SampleHandler: RPBroadcastSampleHandler {
  private let transport = BroadcastTransport()
  private var compressor: VTCompressionSession?
  private var frameIndex: Int64 = 0
  private var dimensions = CGSize.zero
  private var metadataSent = false

  override func broadcastStarted(withSetupInfo setupInfo: [String: NSObject]?) {
    transport.connect()
  }

  override func broadcastPaused() {}

  override func broadcastResumed() {}

  override func broadcastFinished() {
    if let compressor {
      VTCompressionSessionCompleteFrames(compressor, untilPresentationTimeStamp: .invalid)
      VTCompressionSessionInvalidate(compressor)
    }
    compressor = nil
    transport.close()
  }

  override func processSampleBuffer(_ sampleBuffer: CMSampleBuffer, with sampleBufferType: RPSampleBufferType) {
    guard sampleBufferType == .video,
          let imageBuffer = CMSampleBufferGetImageBuffer(sampleBuffer)
    else { return }

    let width = CVPixelBufferGetWidth(imageBuffer)
    let height = CVPixelBufferGetHeight(imageBuffer)
    if compressor == nil || dimensions.width != CGFloat(width) || dimensions.height != CGFloat(height) {
      compressor.map { VTCompressionSessionInvalidate($0) }
      compressor = makeCompressor(width: width, height: height)
      dimensions = CGSize(width: width, height: height)
      frameIndex = 0
      metadataSent = false
    }
    guard let compressor else { return }

    frameIndex &+= 1
    var properties: CFDictionary?
    if frameIndex == 1 {
      properties = [kVTEncodeFrameOptionKey_ForceKeyFrame: true] as CFDictionary
    }
    let timestamp = CMSampleBufferGetPresentationTimeStamp(sampleBuffer)
    VTCompressionSessionEncodeFrame(
      compressor,
      imageBuffer: imageBuffer,
      presentationTimeStamp: timestamp,
      duration: .invalid,
      frameProperties: properties,
      sourceFrameRefcon: nil,
      infoFlagsOut: nil
    )
  }

  private func makeCompressor(width: Int, height: Int) -> VTCompressionSession? {
    var session: VTCompressionSession?
    let callback: VTCompressionOutputCallback = { refcon, _, status, _, sampleBuffer in
      guard status == noErr,
            let refcon,
            let sampleBuffer
      else { return }
      let handler = Unmanaged<SampleHandler>.fromOpaque(refcon).takeUnretainedValue()
      handler.handleEncoded(sampleBuffer)
    }
    let status = VTCompressionSessionCreate(
      allocator: kCFAllocatorDefault,
      width: Int32(width),
      height: Int32(height),
      codecType: kCMVideoCodecType_H264,
      encoderSpecification: nil,
      imageBufferAttributes: nil,
      compressedDataAllocator: nil,
      outputCallback: callback,
      refcon: Unmanaged.passUnretained(self).toOpaque(),
      compressionSessionOut: &session
    )
    guard status == noErr, let session else { return nil }

    VTSessionSetProperty(session, key: kVTCompressionPropertyKey_RealTime, value: kCFBooleanTrue)
    VTSessionSetProperty(session, key: kVTCompressionPropertyKey_AllowFrameReordering, value: kCFBooleanFalse)
    VTSessionSetProperty(session, key: kVTCompressionPropertyKey_ProfileLevel, value: kVTProfileLevel_H264_Baseline_AutoLevel)
    VTSessionSetProperty(session, key: kVTCompressionPropertyKey_MaxKeyFrameInterval, value: NSNumber(value: 30))
    VTSessionSetProperty(session, key: kVTCompressionPropertyKey_ExpectedFrameRate, value: NSNumber(value: 30))
    VTSessionSetProperty(session, key: kVTCompressionPropertyKey_AverageBitRate, value: NSNumber(value: 5_000_000))
    VTCompressionSessionPrepareToEncodeFrames(session)
    return session
  }

  private func handleEncoded(_ sampleBuffer: CMSampleBuffer) {
    guard let dataBuffer = CMSampleBufferGetDataBuffer(sampleBuffer),
          let format = CMSampleBufferGetFormatDescription(sampleBuffer),
          let data = blockBufferData(dataBuffer),
          let timestamp = timestampMicros(CMSampleBufferGetPresentationTimeStamp(sampleBuffer))
    else { return }

    if !metadataSent, let configuration = h264Configuration(format) {
      transport.sendMetadata(codec: configuration.codec, description: configuration.avcC, width: dimensions.width.int, height: dimensions.height.int)
      metadataSent = true
    }
    let keyFrame = isKeyFrame(sampleBuffer)
    transport.sendFrame(makeFramePacket(data: data, timestamp: timestamp, keyFrame: keyFrame))
  }

  private func blockBufferData(_ buffer: CMBlockBuffer) -> Data? {
    var length = 0
    var pointer: UnsafeMutablePointer<Int8>?
    guard CMBlockBufferGetDataPointer(buffer, atOffset: 0, lengthAtOffsetOut: nil, totalLengthOut: &length, dataPointerOut: &pointer) == kCMBlockBufferNoErr,
          let pointer
    else { return nil }
    return Data(bytes: pointer, count: length)
  }

  private func timestampMicros(_ time: CMTime) -> UInt64? {
    guard time.isValid, time.isNumeric else { return nil }
    return UInt64(max(0, CMTimeGetSeconds(time) * 1_000_000))
  }

  private func isKeyFrame(_ sampleBuffer: CMSampleBuffer) -> Bool {
    guard let attachments = CMSampleBufferGetSampleAttachmentsArray(sampleBuffer, createIfNecessary: false) as? [[String: Any]],
          let notSync = attachments.first?[kCMSampleAttachmentKey_NotSync as String] as? Bool
    else { return true }
    return !notSync
  }

  private func makeFramePacket(data: Data, timestamp: UInt64, keyFrame: Bool) -> Data {
    var packet = Data([0x49, 0x4d, 0x56, 0x31, keyFrame ? 1 : 0, 0, 0, 0])
    var bigEndian = timestamp.bigEndian
    withUnsafeBytes(of: &bigEndian) { packet.append(contentsOf: $0) }
    packet.append(data)
    return packet
  }
}

private struct H264Configuration {
  let codec: String
  let avcC: Data
}

private func h264Configuration(_ format: CMVideoFormatDescription) -> H264Configuration? {
  var nalLength: Int32 = 0
  var spsPointer: UnsafePointer<UInt8>?
  var spsSize = 0
  var ppsPointer: UnsafePointer<UInt8>?
  var ppsSize = 0
  guard CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
    format,
    parameterSetIndex: 0,
    parameterSetPointerOut: &spsPointer,
    parameterSetSizeOut: &spsSize,
    parameterSetCountOut: nil,
    nalUnitHeaderLengthOut: &nalLength
  ) == noErr,
  CMVideoFormatDescriptionGetH264ParameterSetAtIndex(
    format,
    parameterSetIndex: 1,
    parameterSetPointerOut: &ppsPointer,
    parameterSetSizeOut: &ppsSize,
    parameterSetCountOut: nil,
    nalUnitHeaderLengthOut: nil
  ) == noErr,
  let spsPointer,
  let ppsPointer,
  spsSize >= 4,
  ppsSize > 0
  else { return nil }

  let sps = Data(bytes: spsPointer, count: spsSize)
  let pps = Data(bytes: ppsPointer, count: ppsSize)
  let codec = String(format: "avc1.%02X%02X%02X", sps[1], sps[2], sps[3])
  var avcC = Data([1, sps[1], sps[2], sps[3], 0xff, 0xe1])
  appendUInt16(&avcC, UInt16(sps.count))
  avcC.append(sps)
  avcC.append(1)
  appendUInt16(&avcC, UInt16(pps.count))
  avcC.append(pps)
  return H264Configuration(codec: codec, avcC: avcC)
}

private func appendUInt16(_ data: inout Data, _ value: UInt16) {
  data.append(UInt8(value >> 8))
  data.append(UInt8(value & 0xff))
}

private extension CGFloat {
  var int: Int { Int(self) }
}
