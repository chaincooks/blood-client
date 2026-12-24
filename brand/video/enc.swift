import AVFoundation
import CoreImage
let out = URL(fileURLWithPath: CommandLine.arguments[1]); try? FileManager.default.removeItem(at: out)
let W = 1080, H = 1920, w = try! AVAssetWriter(outputURL: out, fileType: .mp4); w.shouldOptimizeForNetworkUse = true
let v = AVAssetWriterInput(mediaType: .video, outputSettings: [AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H,
  AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2, AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2, AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
  AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 16_000_000, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel, AVVideoMaxKeyFrameIntervalKey: 60, AVVideoExpectedSourceFrameRateKey: 60]])
let ad = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: v, sourcePixelBufferAttributes: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H])
let au = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 256000])
w.add(v); w.add(au)
let song = AVURLAsset(url: URL(fileURLWithPath: "music.wav")), r = try! AVAssetReader(asset: song), ro = AVAssetReaderTrackOutput(track: song.tracks(withMediaType: .audio)[0], outputSettings: [AVFormatIDKey: kAudioFormatLinearPCM]); r.add(ro); r.startReading()
guard w.startWriting() else { fatalError("\(w.error!)") }; w.startSession(atSourceTime: .zero)
let cs = CGColorSpace(name: CGColorSpace.itur_709)!, src = CGColorSpace(name: CGColorSpace.sRGB)!
_ = src
let g = DispatchGroup(); g.enter(); g.enter(); var i = 0
v.requestMediaDataWhenReady(on: DispatchQueue(label: "v")) { while v.isReadyForMoreMediaData { if i == 600 { v.markAsFinished(); g.leave(); return }
  autoreleasepool { let im = CGImageSourceCreateImageAtIndex(CGImageSourceCreateWithURL(URL(fileURLWithPath: "f/\(i).jpg") as CFURL, nil)!, 0, nil)!; var pb: CVPixelBuffer?; CVPixelBufferPoolCreatePixelBuffer(nil, ad.pixelBufferPool!, &pb); CVPixelBufferLockBaseAddress(pb!, [])
    // Keep the numbers as they are: players show 709 video with the same curve as sRGB pages.
    let c = CGContext(data: CVPixelBufferGetBaseAddress(pb!), width: W, height: H, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(pb!), space: im.colorSpace ?? cs, bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
    c.draw(im, in: CGRect(x: 0, y: 0, width: W, height: H)); CVPixelBufferUnlockBaseAddress(pb!, []); CVBufferSetAttachment(pb!, kCVImageBufferColorPrimariesKey, kCVImageBufferColorPrimaries_ITU_R_709_2, .shouldPropagate); CVBufferSetAttachment(pb!, kCVImageBufferTransferFunctionKey, kCVImageBufferTransferFunction_ITU_R_709_2, .shouldPropagate); CVBufferSetAttachment(pb!, kCVImageBufferYCbCrMatrixKey, kCVImageBufferYCbCrMatrix_ITU_R_709_2, .shouldPropagate)
    ad.append(pb!, withPresentationTime: CMTime(value: Int64(i), timescale: 60)) }; i += 1 } }
au.requestMediaDataWhenReady(on: DispatchQueue(label: "a")) { while au.isReadyForMoreMediaData { if let s = ro.copyNextSampleBuffer() { au.append(s) } else { au.markAsFinished(); g.leave(); return } } }
g.wait(); w.endSession(atSourceTime: CMTime(value: 600, timescale: 60)); let d = DispatchSemaphore(value: 0); w.finishWriting { d.signal() }; d.wait(); print(w.status == .completed ? "ok" : "failed \(String(describing: w.error))")
